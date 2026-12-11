import { expect, test } from 'bun:test';
import { upgradeLegacyServoSources } from '../../src/studio/servo-source-upgrade';

const legacy = {
  'Servo.ino': 'void studioServoTuneService() { /* PWM */ }',
  'protocol.cpp': 'void Arduino::service() {\n  serviceAbort();\n  ATOMIC_BLOCK(ATOMIC_RESTORESTATE) { customFlightState(); }\n}\nvoid customMission() {}',
  'DroneEasy.cpp': 'void DroneEasy::poll() const { serviceStudioLedStrip(); }\nvoid customAccessory() {}',
  'Main.ino': 'void setup() { drone.beginDefault(); }\nvoid loop() { drone.poll(); }',
};

test('old saved board files regain PWM servicing and poll without losing custom code', () => {
  const upgraded = upgradeLegacyServoSources(legacy);
  expect(upgraded['protocol.cpp']).toContain('serviceAbort();\n  studioServoTuneService();');
  expect(upgraded['protocol.cpp']).toContain('extern void studioServoTuneService();');
  expect(upgraded['protocol.cpp']).toContain('customFlightState();');
  expect(upgraded['protocol.cpp']).toContain('void customMission() {}');
  expect(upgraded['DroneEasy.cpp']).toContain('pArduino->service(); serviceStudioLedStrip();');
  expect(upgraded['DroneEasy.cpp']).toContain('void customAccessory() {}');
  expect(upgraded['Main.ino']).toBe(legacy['Main.ino']);
  expect(legacy['protocol.cpp']).not.toContain('studioServoTuneService');
});

test('upgrading is idempotent and leaves modern files unchanged', () => {
  const upgraded = upgradeLegacyServoSources(legacy);
  expect(upgradeLegacyServoSources(upgraded)).toBe(upgraded);
  expect(upgraded['protocol.cpp'].match(/  studioServoTuneService\(\);/g)).toHaveLength(1);
});

test('unrelated custom implementations and projects without live PWM are preserved', () => {
  const custom = { ...legacy, 'protocol.cpp': 'void Arduino::service(){customService();}', 'DroneEasy.cpp': 'void DroneEasy::poll() const { customPoll(); }' };
  expect(upgradeLegacyServoSources(custom)).toBe(custom);
  const withoutServo = { ...legacy, 'Servo.ino': '' };
  expect(upgradeLegacyServoSources(withoutServo)).toBe(withoutServo);
});

test('the new handshake is added only to projects with the PWM polling hook', () => {
  const ping = 'if (studioCommandLength == 4 && memcmp(studioCommand, "PING", 4) == 0) { Serial.println(F("!READY")); }';
  const old = { ...legacy, 'protocol.cpp': ping + '\n' + legacy['protocol.cpp'] };
  const upgraded = upgradeLegacyServoSources(old);
  expect(upgraded['protocol.cpp']).toContain('"PING2"');
  expect(upgraded['protocol.cpp']).toContain('F("!READY2")');
  expect(upgraded['protocol.cpp']).toContain('F("!READY")');
  expect(upgradeLegacyServoSources(upgraded)).toBe(upgraded);
  const custom = { ...old, 'protocol.cpp': ping + '\nvoid Arduino::service(){customService();}' };
  expect(upgradeLegacyServoSources(custom)['protocol.cpp']).not.toContain('"PING2"');
});
