import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { openFirmware } from '../../src/studio/firmware-bundle';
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

test('stock saved firmware gets both setup servo recovery hooks without rewriting the user sketch', () => {
  const stock = openFirmware(readFileSync(new URL('../../firmware/studio.avr.aes', import.meta.url)));
  const sketch = 'void setup() { drone.beginDefault(); drone.servoRelease(PORT4, 1700); }';
  const saved = { ...stock, 'Main.ino': sketch };
  const upgraded = upgradeLegacyServoSources(saved);
  expect(upgraded['Servo.ino']).toContain('rememberSetupPulse(position, pulseWidth);');
  expect(upgraded['Servo.ino']).toContain('studioReturningSetupServos = false;');
  expect(upgraded['protocol.cpp']).toContain('studioBeginServoSetup();\n  setup();\n  const bool hasSetupServos = studioFinishServoSetup();');
  expect(upgraded['protocol.cpp']).toContain('studioStartServoRecovery();');
  expect(upgraded['Main.ino']).toBe(sketch);
  expect(upgradeLegacyServoSources(upgraded)).toBe(upgraded);
  expect(upgradeLegacyServoSources({ ...saved, 'protocol.cpp': 'void Arduino::service() {}' })['Servo.ino']).toBe(stock['Servo.ino']);
});

test('saved servo-only recovery also restores the captured Studio LED setup', () => {
  const stock = openFirmware(readFileSync(new URL('../../firmware/studio.avr.aes', import.meta.url)));
  const servoOnly = upgradeLegacyServoSources({ ...stock, 'DroneEasy.cpp': '' });
  expect(servoOnly['protocol.cpp']).toContain('if (returnServos) studioStartServoRecovery();');
  const saved = { ...servoOnly, 'DroneEasy.cpp': stock['DroneEasy.cpp'] };
  const upgraded = upgradeLegacyServoSources(saved);
  expect(upgraded['DroneEasy.cpp']).toContain('studioLedSetup.brightness = studioLedStrip.getBrightness();');
  expect(upgraded['DroneEasy.cpp']).toContain('memcpy(pixels, studioLedSetup.pixels, sizeof studioLedSetup.pixels);');
  expect(upgraded['protocol.cpp']).toContain('const bool hasSetupLed = studioSaveLedSetup();');
  expect(upgraded['protocol.cpp']).toContain('studioRestoreLedSetup();\n    studioStartServoRecovery();');
  expect(upgraded['Servo.ino']).toBe(servoOnly['Servo.ino']);
  expect(upgradeLegacyServoSources(upgraded)).toBe(upgraded);
});

test('saved height-relay firmware without the newer position reset still recovers setup outputs', () => {
  const stock = openFirmware(readFileSync(new URL('../../firmware/studio.avr.aes', import.meta.url)));
  const protocol = stock['protocol.cpp'].replace(
    /(      fcTiltKeyState = FcTiltKeyState::Idle;)[\s\S]*?(\n    }\n  }\n  if \(fcTiltKeyState != FcTiltKeyState::Idle\) return;)/,
    '$1$2',
  );
  expect(protocol).not.toBe(stock['protocol.cpp']);
  const saved = { ...stock, 'protocol.cpp': protocol };
  const upgraded = upgradeLegacyServoSources(saved);
  expect(upgraded['protocol.cpp']).toContain('studioRestoreLedSetup();\n    studioStartServoRecovery();');
  expect(upgraded['protocol.cpp']).toContain('if (studioServoRecoveryActive()) {\n    awaitingFreshKey = true;\n    awaitingRelease = true;');
  expect(upgraded['protocol.cpp']).not.toContain('Drop the old position mode after a flip');
  expect(upgradeLegacyServoSources(upgraded)).toBe(upgraded);
});

test('20 ms Nano frames split the low period below the AVR delayMicroseconds limit', () => {
  const stock = openFirmware(readFileSync(new URL('../../firmware/studio.avr.aes', import.meta.url)));
  const files = upgradeLegacyServoSources(stock);
  const servo = files['Servo.ino'];
  expect(servo.match(/delayMicroseconds\(SERVO_FRAME_US \/ 2\);/g)).toHaveLength(5);
  for (const pulse of ['pulse1', 'pulse2', 'lastPulse']) {
    expect(servo).toContain('delayMicroseconds(SERVO_FRAME_US / 2 - ' + pulse + ');');
  }
  expect(upgradeLegacyServoSources(files)).toBe(files);
});
