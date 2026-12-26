import { commandGroupEnglish } from '@/studio/catalog';
import { flightBasics, flightWaits, flightLabel, moreGroups, directions } from '@/studio/flight-toolbox';
import { printStep } from '@/studio/program';
import type { Template } from './cpp-blocks';

const statements = (...codes: string[]): Template[] => codes.map((code) => ({ code }));
const values = (...codes: string[]): Template[] => codes.map((code) => ({ code, value: true }));

export function categories(en: boolean) {
  return [
    {
      name: flightLabel(en),
      colour: '210',
      items: statements(
        ...flightBasics.map((c) => {
          const code = printStep({
            name: c.name,
            args: c.args.map((arg) => arg.value),
          });
          const wait = flightWaits.get(c.name);
          return wait ? code + '\ndrone.wait(' + wait + ');' : code;
        }),
        'delay(1000);',
      ),
    },
    {
      name: en ? 'Fly by time' : 'บินตามเวลา',
      colour: '215',
      items: statements(
        ...directions.map((_, i) => `drone.direction(${i + 1}, 2);\ndrone.wait(1000);\ndrone.posHold(2);`),
      ),
    },
    {
      name: en ? 'Program' : 'โปรแกรม',
      colour: '195',
      items: statements(
        '#include "DroneEasy.hpp"\n',
        'void setup() {\n}',
        'void loop() {\n}',
        'void key1() {\n}',
        'void myMission() {\n}',
        'void myMission(int n) {\n}',
        'int calculate(int n) { return n; }',
        'myMission();',
        'myMission(0);',
        'drone.beginDefault();',
        'drone.onKey1(key1);',
        'drone.poll();',
        '// ...\n',
      ),
    },
    {
      name: en ? 'Variables' : 'ตัวแปร',
      colour: '32',
      items: [
        ...statements(
          'int value = 0;',
          'const unsigned long started = millis();',
          'constexpr uint8_t port = PORT5;',
          'bool flag = true;',
          'unsigned long timer = 0;',
          'int value;',
          'value = 0;',
          'value += 1;',
          'value++;',
        ),
        ...values('value', '0', '1000UL', 'true', 'PORT4', 'PORT5', 'millis()'),
      ],
    },
    {
      name: en ? 'Control' : 'ควบคุม',
      colour: '280',
      items: statements(
        'if (true) {\n}',
        'if (true) {\n} else {\n}',
        'if (true) return;',
        'while (true) {\n}',
        'for (int i = 0; i < 3; ++i) {\n}',
        'return;',
        'return 0;',
        'break;',
        'continue;',
        'drone.wait(5);',
      ),
    },
    {
      name: en ? 'Operators' : 'ตัวดำเนินการ',
      colour: '125',
      items: values(
        '0 + 1',
        '0 - 1',
        '1 * 2',
        '1 / 2',
        '1 % 2',
        '0 >= 1',
        '0 == 1',
        'true && false',
        'true || false',
        '!true',
        'true ? 1 : 0',
        '(0)',
        'sizeof(value)',
        '-value',
        '&value',
        '*ptr',
        'calculate(0)',
      ),
    },
    {
      name: en ? 'Arrays' : 'อาร์เรย์',
      colour: '175',
      items: [
        ...statements(
          'const uint8_t colors[][3] = {\n  {255, 0, 0}, {0, 255, 0}, {0, 0, 255},\n  {255, 255, 0}, {0, 255, 255}, {255, 0, 255}\n};',
          'int data[3] = {0, 0, 0};',
          'const uint8_t* rgb = colors[0];',
          'constexpr uint8_t count = sizeof(colors) / sizeof(colors[0]);',
        ),
        ...values(
          'data[0]',
          'colors[0][0]',
          '{{0,0,0},{0,0,0},{0,0,0},{0,0,0},{0,0,0},{0,0,0}}',
          '{0, 0, 0}',
          'sizeof(data[0])',
        ),
      ],
    },
    {
      name: en ? 'Remote & time' : 'รีโมตและเวลา',
      colour: '210',
      items: [
        ...values('millis()', 'pArduino->cancelled()', 'drone.heightCm()', 'studioSetServoTune(4, 1500)'),
        ...statements(
          'extern bool studioSetServoTune(uint8_t port, int pulseWidth);',
          'drone.poll();',
          'drone.wait(5);',
          'drone.ledBrightness(PORT5, 24);',
          'drone.ledColor(PORT5, 255, 255, 255);',
          'drone.servoRelease(PORT4, 1500);',
          'drone.onKey1(key1);',
          'drone.onKeyTap(Arduino::KEY_1, key1, key1Double);',
        ),
      ],
    },
    ...moreGroups.map((group) => ({
      name: en ? (commandGroupEnglish[group.label] ?? group.label) : group.label,
      colour: '210',
      items: statements(
        ...group.commands.map((c) => printStep({ name: c.name, args: c.args.map((arg) => arg.value) })),
      ),
    })),
  ];
}
