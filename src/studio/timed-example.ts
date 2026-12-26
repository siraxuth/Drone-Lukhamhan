export const timedExample = `#include "DroneEasy.hpp"
extern bool studioSetServoTune(uint8_t port, int pulseWidth);
constexpr uint8_t LED_PORT = PORT5;
constexpr uint8_t SERVO_PIN = PORT4;
constexpr uint8_t SERVO_CHANNEL = 4;
constexpr int SERVO_HOME = 1500;
constexpr int SERVO_LEFT = 1300;
constexpr int SERVO_RIGHT = 1700;
const uint8_t colors[][3] = {
 {255,0,0},{0,255,0},{0,0,255},{255,255,0},{0,255,255},{255,0,255}
};
constexpr uint8_t COLOR_COUNT = sizeof(colors) / sizeof(colors[0]);
void key1() {
 const unsigned long started = millis();
 unsigned long nextLed = 0;
 unsigned long nextServo = 0;
 uint8_t colorIndex = 0;
 bool goRight = true;
 while (true) {
   drone.poll();
   if (pArduino->cancelled()) return;
   const unsigned long elapsed = millis() - started;
   if (elapsed >= 90000UL) return;
   if (elapsed >= nextLed) {
     const uint8_t* rgb = colors[colorIndex];
     drone.ledColor(LED_PORT, rgb[0], rgb[1], rgb[2]);
     colorIndex = (colorIndex + 1) % COLOR_COUNT;
     nextLed += 3000UL;
   }
   if (elapsed >= nextServo) {
     if (!studioSetServoTune(SERVO_CHANNEL, goRight ? SERVO_RIGHT : SERVO_LEFT)) return;
     goRight = !goRight;
     nextServo += 10000UL;
   }
   drone.wait(5);
 }
}
void setup() {
 drone.beginDefault();
 drone.ledBrightness(LED_PORT, 24);
 drone.ledColor(LED_PORT, 255, 255, 255);
 drone.servoRelease(SERVO_PIN, SERVO_HOME);
}
void loop() { drone.onKey1(key1); drone.poll(); }`;
