import { upgradeStudioSetupRecovery } from './servo-setup-recovery';

/** Repair the stock polling hooks and add recovery support to saved Studio board files. */
export function upgradeLegacyServoSources(files: Record<string, string>) {
  if (!/\bvoid\s+studioServoTuneService\s*\(/.test(files['Servo.ino'] ?? '')) return files;
  let upgraded = files;
  const replace = (name: string, pattern: RegExp, replacement: string) => {
    const before = files[name];
    if (!before) return;
    const after = before.replace(pattern, replacement);
    if (after === before) return;
    if (upgraded === files) upgraded = { ...files };
    upgraded[name] = after;
  };
  // Match the known legacy function opening, preserving its entire flight-service body.
  replace('protocol.cpp',
    /(void\s+Arduino::service\s*\(\s*\)\s*\{\s*serviceAbort\s*\(\s*\)\s*;)(\s*ATOMIC_BLOCK\b)/,
    'extern void studioServoTuneService();\n\n$1\n  studioServoTuneService();$2');
  replace('DroneEasy.cpp',
    /void\s+DroneEasy::poll\s*\(\s*\)\s*const\s*\{\s*serviceStudioLedStrip\s*\(\s*\)\s*;\s*\}/,
    'void DroneEasy::poll() const { pArduino->service(); serviceStudioLedStrip(); }');
  const protocol = upgraded['protocol.cpp'] ?? '';
  // Advertise the newer handshake only when the known PWM polling hook is present.
  // Keep PING for older Studio clients; those boards otherwise ACK without moving.
  if (!protocol.includes('"PING2"') && /void\s+Arduino::service\s*\(\s*\)\s*\{\s*serviceAbort\s*\(\s*\)\s*;\s*studioServoTuneService\s*\(\s*\)\s*;/.test(protocol)) {
    const ping = 'if (studioCommandLength == 4 && memcmp(studioCommand, "PING", 4) == 0) {';
    const after = protocol.replace(ping, `if (studioCommandLength == 5 && memcmp(studioCommand, "PING2", 5) == 0) {\n          Serial.println(F("!READY2"));\n        } else ${ping}`);
    if (after !== protocol) {
      if (upgraded === files) upgraded = { ...files };
      upgraded['protocol.cpp'] = after;
    }
  }
  upgraded = upgradeStudioSetupRecovery(upgraded);
  // The 16 MHz AVR core multiplies delayMicroseconds by four in a uint16_t.
  // Split the low part of a 20 ms PWM frame so it cannot wrap at 16384 µs.
  const servo = upgraded['Servo.ino'] ?? '';
  if (servo.includes('static void writeDualServoFrame(') && servo.includes('studioBeginServoSetup()')) {
    const fixed = servo.replace(/^( +)delayMicroseconds\(SERVO_FRAME_US( - (?:pulse1|pulse2|lastPulse))?\);$/gm,
      (_, indent, tail) => indent + 'delayMicroseconds(SERVO_FRAME_US / 2);\n' +
        indent + 'delayMicroseconds(SERVO_FRAME_US / 2' + (tail ?? '') + ');');
    if (fixed !== servo) upgraded = {...upgraded, 'Servo.ino':fixed};
  }
  return upgraded;
}
