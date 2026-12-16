// Existing projects can carry their own copy of the Studio board sources.
// Apply the hooks together, only to runtimes with the expected servo/tilt code.
type SourceEdit = readonly [string, string];

function applyEdits(source: string, edits: readonly SourceEdit[]) {
  let result = source;
  for (const [before, after] of edits) {
    const index = result.indexOf(before);
    if (index < 0 || result.indexOf(before, index + before.length) >= 0) return;
    result = result.replace(before, () => after);
  }
  return result;
}

const servoEdits: readonly SourceEdit[] = [
  ['  bool valid;\n};\n\nstatic ServoPosition', '  bool valid;\n  int setupPulse;\n};\n\nstatic ServoPosition'],
  ['static ServoPosition servoPositions[SERVO_TRACKED_PIN_COUNT];', `static ServoPosition servoPositions[SERVO_TRACKED_PIN_COUNT];
enum class ServoSetupPhase : uint8_t { Waiting, Recording, Finished };
static ServoSetupPhase servoSetupPhase = ServoSetupPhase::Waiting;
static bool servoHasSetupTargets = false;

// Keep Arduino's generated prototypes from referring to ServoPosition too early.
static void rememberSetupPulse(ServoPosition* position, int pulse);
static void queueStudioServoPulse(const ServoPosition& position, int pulseWidth);

void studioBeginServoSetup() { servoSetupPhase = ServoSetupPhase::Recording; }

bool studioFinishServoSetup() {
  servoSetupPhase = ServoSetupPhase::Finished;
  return servoHasSetupTargets;
}

bool studioServoSetupFinished() { return servoSetupPhase == ServoSetupPhase::Finished; }

static void rememberSetupPulse(ServoPosition* position, int pulse) {
  if (servoSetupPhase != ServoSetupPhase::Recording || !position || pulse <= 0 || pulse >= SERVO_FRAME_US) return;
  position->setupPulse = pulse;
  servoHasSetupTargets = true;
}`],
  ['  ServoPosition* position = findServoPosition(port_pin);', `  ServoPosition* position = findServoPosition(port_pin);
  rememberSetupPulse(position, pulseWidth);`],
  ['  ServoPosition* position2 = findServoPosition(port_pin2);', `  ServoPosition* position2 = findServoPosition(port_pin2);
  rememberSetupPulse(position1, pulse1);
  rememberSetupPulse(position2, pulse2);`],
  ['bool studioSetServoTune(uint8_t port, int pulseWidth) {', `static bool studioReturningSetupServos = false;
static uint8_t studioNextSetupServo = 0;

static void queueStudioServoPulse(const ServoPosition& position, int pulseWidth) {
  studioTunePosition = position;
  studioTunePosition.pulse = pulseWidth;
  studioTuneFrameAt = 0;
  studioTuneHoldFrames = 0;
  studioTuneActive = true;
}

bool studioServoRecoveryActive() { return studioReturningSetupServos; }

void studioStartServoRecovery() {
  if (!servoHasSetupTargets) return;
  studioTuneActive = false;
  studioNextSetupServo = 0;
  studioReturningSetupServos = true;
}

bool studioSetServoTune(uint8_t port, int pulseWidth) {
  if (studioReturningSetupServos) return false;`],
  [`  studioTunePosition = *position;
  studioTunePosition.pin = pin;
  studioTunePosition.pulse = pulseWidth;
  studioTunePosition.valid = true;
  studioTunePosition.used = true;
  studioTuneFrameAt = 0;
  studioTuneHoldFrames = 0;
  studioTuneActive = true;`, '  queueStudioServoPulse(*position, pulseWidth);'],
  ['void studioServoTuneStop() { studioTuneActive = false; }', `void studioServoTuneStop() {
  studioTuneActive = false;
  studioReturningSetupServos = false;
}`],
  ['void studioServoTuneService() {', `void studioServoTuneService() {
  if (studioReturningSetupServos && !studioTuneActive) {
    while (studioNextSetupServo < SERVO_TRACKED_PIN_COUNT && !studioTuneActive) {
      const ServoPosition& position = servoPositions[studioNextSetupServo++];
      if (position.setupPulse > 0) queueStudioServoPulse(position, position.setupPulse);
    }
    if (!studioTuneActive) studioReturningSetupServos = false;
  }`],
];

const protocolEdits: readonly SourceEdit[] = [
  ['Arduino *pArduino = &controller;', `Arduino *pArduino = &controller;

extern bool studioFinishServoSetup();
extern void studioBeginServoSetup();
extern bool studioServoSetupFinished();
extern void studioStartServoRecovery();
extern bool studioServoRecoveryActive();
static volatile bool servoReturnPending = false;

#if defined(ARDUINO_ARCH_AVR) && defined(__AVR_ATmega328P__)
// Preserve the Nano's startup order and bracket the actual setup() function.
// A sketch with its own entry point can supply a strong main instead.
void initVariant() __attribute__((weak));
void initVariant() {}
int main() __attribute__((weak));
int main() {
  init();
  initVariant();
  studioBeginServoSetup();
  setup();
  const bool hasSetupServos = studioFinishServoSetup();
  for (;;) {
    if (hasSetupServos) pArduino->service();
    loop();
    if (serialEventRun) serialEventRun();
  }
}
#endif`],
  ['      fcTiltKeyState = FcTiltKeyState::Inverted;', `      fcTiltKeyState = FcTiltKeyState::Inverted;
      servoReturnPending = false;`],
  ['      fcTiltKeyState = FcTiltKeyState::AwaitingNeutral;', `      fcTiltKeyState = FcTiltKeyState::AwaitingNeutral;
      servoReturnPending = true;`],
  ['  if (key == KEY_14 && m_remoteKey != KEY_14) abortRequested = true;', `  if (key == KEY_14 && m_remoteKey != KEY_14) {
    servoReturnPending = false;
    abortRequested = true;
  }`],
  ['  studioServoTuneService();\n  ATOMIC_BLOCK(ATOMIC_RESTORESTATE) {', `  studioServoTuneService();
  const bool setupFinished = studioServoSetupFinished();
  bool returnServos = false;
  ATOMIC_BLOCK(ATOMIC_RESTORESTATE) {
    // The FC upright event is sufficient for servo recovery. Flight still
    // requires a fresh neutral remote packet in the existing branch below.
    if (servoReturnPending && setupFinished && !missionActive &&
        fcTiltKeyState != FcTiltKeyState::Inverted && !abortRequested && commandRead) {
      servoReturnPending = false;
      returnServos = true;
    }`],
  ['      awaitingFreshKey = true;\n      awaitingRelease = false;', `      awaitingFreshKey = true;
      awaitingRelease = true;`],
  ['  if (fcTiltKeyState != FcTiltKeyState::Idle) return;\n  if (!missionActive', `  if (returnServos) studioStartServoRecovery();
  if (fcTiltKeyState != FcTiltKeyState::Idle || studioServoRecoveryActive()) return;
  if (!missionActive`],
];

const ledEdits: readonly SourceEdit[] = [
  ['unsigned long studioLedLastFrame = 0;', `unsigned long studioLedLastFrame = 0;

// The Studio strip is RGB/GRB. Keep the already brightness-scaled bytes so
// static colors and individually set pixels come back exactly as displayed.
struct StudioLedSetup {
  uint8_t pixels[studioLedCount * 3];
  uint8_t pin;
  uint8_t brightness;
  bool flowing;
  bool valid;
};
StudioLedSetup studioLedSetup;`],
  [`void serviceStudioLedStrip() {
  if (!studioLedFlowing || millis() - studioLedLastFrame < 50) return;
  studioLedLastFrame = millis();
  for`, `void showStudioLedFlowFrame() {
  studioLedLastFrame = millis();
  for`],
  ['  studioLedHue += 3;\n}\n}', `  studioLedHue += 3;
}

void serviceStudioLedStrip() {
  if (studioLedFlowing && millis() - studioLedLastFrame >= 50) showStudioLedFlowFrame();
}
}

bool studioSaveLedSetup() {
  const uint8_t* pixels = studioLedStrip.getPixels();
  if (!studioLedStarted || !pixels) return false;
  memcpy(studioLedSetup.pixels, pixels, sizeof studioLedSetup.pixels);
  studioLedSetup.pin = studioLedPin;
  studioLedSetup.brightness = studioLedStrip.getBrightness();
  studioLedSetup.flowing = studioLedFlowing;
  studioLedSetup.valid = true;
  return true;
}

void studioRestoreLedSetup() {
  if (!studioLedSetup.valid) return;
  selectStudioLedPort(studioLedSetup.pin);
  beginStudioLedStrip();
  uint8_t* pixels = studioLedStrip.getPixels();
  if (!pixels) return;
  studioLedStrip.setBrightness(studioLedSetup.brightness);
  studioLedFlowing = studioLedSetup.flowing;
  if (studioLedFlowing) {
    studioLedHue = 0;
    showStudioLedFlowFrame();
  } else {
    memcpy(pixels, studioLedSetup.pixels, sizeof studioLedSetup.pixels);
    studioLedStrip.show();
  }
}

void studioTickSetupLed() { serviceStudioLedStrip(); }`],
];

const ledProtocolEdits: readonly SourceEdit[] = [
  ['extern bool studioFinishServoSetup();', `extern bool studioFinishServoSetup();
extern bool studioSaveLedSetup();
extern void studioRestoreLedSetup();
extern void studioTickSetupLed();`],
  [`  const bool hasSetupServos = studioFinishServoSetup();
  for (;;) {
    if (hasSetupServos) pArduino->service();
    loop();`, `  const bool hasSetupServos = studioFinishServoSetup();
  const bool hasSetupLed = studioSaveLedSetup();
  for (;;) {
    if (hasSetupServos || hasSetupLed) pArduino->service();
    loop();
    if (hasSetupLed) studioTickSetupLed();`],
  ['  bool returnServos = false;', '  bool restoreSetupOutputs = false;'],
  ['      returnServos = true;', '      restoreSetupOutputs = true;'],
  ['  if (returnServos) studioStartServoRecovery();', `  if (restoreSetupOutputs) {
    studioRestoreLedSetup();
    studioStartServoRecovery();
  }`],
];

function upgradeLedSetupRecovery(files: Record<string, string>) {
  const drone = files['DroneEasy.cpp'];
  const protocol = files['protocol.cpp'];
  if (!drone || !protocol) return files;

  const updatedDrone = drone.includes('bool studioSaveLedSetup() {') ? drone
    : applyEdits(drone.replace(/\r\n/g, '\n'), ledEdits);
  const updatedProtocol = protocol.includes('extern bool studioSaveLedSetup();') ? protocol
    : applyEdits(protocol.replace(/\r\n/g, '\n'), ledProtocolEdits);
  if (!updatedDrone || !updatedProtocol || (updatedDrone === drone && updatedProtocol === protocol)) return files;
  return { ...files, 'DroneEasy.cpp': updatedDrone, 'protocol.cpp': updatedProtocol };
}

export function upgradeStudioSetupRecovery(files: Record<string, string>) {
  const servo = files['Servo.ino'];
  const protocol = files['protocol.cpp'];
  if (!servo || !protocol) return files;

  const updatedServo = servo.includes('void studioStartServoRecovery() {') ? servo
    : applyEdits(servo.replace(/\r\n/g, '\n'), servoEdits);
  const updatedProtocol = protocol.includes('static volatile bool servoReturnPending') ? protocol
    : applyEdits(protocol.replace(/\r\n/g, '\n'), protocolEdits);
  if (!updatedServo || !updatedProtocol) return files;
  const upgraded = updatedServo === servo && updatedProtocol === protocol
    ? files : { ...files, 'Servo.ino': updatedServo, 'protocol.cpp': updatedProtocol };
  return upgradeLedSetupRecovery(upgraded);
}
