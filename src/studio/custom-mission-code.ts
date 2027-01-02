import type { FlightConfig } from '@/flight/engine';
import { dualCommand } from '@/flight/servo-gates';

type Point = { x: number; y: number };
const radians = (angle: number) => angle * Math.PI / 180;

export type RouteOptions = { approach?: number; transit?: number; forwardFirst?: boolean; closestSide?: boolean };

export function customMissionCode(flight: FlightConfig, options: RouteOptions = {}) {
  const rules = flight.missionRules;
  if (!rules) return '';
  const keys = [...new Set(rules.steps.map(step => step.key))];
  const bodies: string[] = [];
  let position = flight.start;
  let yaw = flight.startYaw ?? 0;
  let launchSurface = flight.platforms.find(pad => pad.padRole === 'takeoff' && pad.x === position.x && pad.y === position.y)?.height ?? 0;
  const gates = flight.servoGates;
  let stock = rules.startLoaded ? [rules.left, rules.right] : [0, 0];

  for (const key of keys) {
    const commands: string[] = [];
    let airborne = false;
    const start = () => {
      if (airborne) return;
      commands.push('drone.calibrateAndDelay(3000);', 'drone.takeOff();', 'drone.wait(3000);');
      airborne = true;
    };
    const hold = () => commands.push('drone.posHold();', 'drone.wait(500);');
    const turn = (angle: number) => {
      const delta = Math.round(((angle - yaw) % 360 + 540) % 360 - 180);
      if (delta) commands.push(`drone.setYaw(${delta < 0 ? 2 : 1}, ${Math.abs(delta)});`);
      yaw += delta;
    };
    const move = (target: Point) => {
      const dx = target.x - position.x;
      const dy = target.y - position.y;
      const angle = radians(yaw);
      const right = Math.round(dx * Math.cos(angle) + dy * Math.sin(angle));
      const forward = Math.round(dx * Math.sin(angle) - dy * Math.cos(angle));
      const along = () => { if (forward) { commands.push(`drone.moveFast${forward > 0 ? 'Forward' : 'Backward'}(${Math.abs(forward)});`); hold(); } };
      const across = () => { if (right) { commands.push(`drone.moveFast${right > 0 ? 'Right' : 'Left'}(${Math.abs(right)});`); hold(); } };
      if (options.forwardFirst) { along(); across(); } else { across(); along(); }
      position = target;
    };
    for (const step of rules.steps.filter(item => item.key === key)) {
      const pad = flight.platforms.find(item => item.id === step.objectId);
      const hoop = flight.hoops?.find(item => item.id === step.objectId);
      const waypoint = flight.waypoints?.find(item => item.id === step.objectId);
      const target = step.action === 'pass' ? hoop ?? waypoint : pad;
      if (!target) return '';
      start();
      const altitude = step.height || (hoop || waypoint
        ? Math.round(((hoop ?? waypoint)!.zMin + (hoop ?? waypoint)!.zMax) / 2 - launchSurface - 6)
        : step.action === 'deliver' ? Math.max(60, (pad?.height ?? 20) - launchSurface + 55) : options.transit ?? 60);
      commands.push(`drone.sh(${Math.max(1, altitude)});`);
      if (step.action === 'pass' && hoop) {
        const side = Math.sin(radians(hoop.yaw)) * (position.x - hoop.x) - Math.cos(radians(hoop.yaw)) * (position.y - hoop.y);
        const reverse = step.reverse ?? (options.closestSide && side > 0);
        const heading = hoop.yaw + (reverse ? 180 : 0);
        const a = radians(heading);
        const clearance = options.approach ?? 65;
        turn(heading);
        move({ x: hoop.x - Math.sin(a) * clearance, y: hoop.y + Math.cos(a) * clearance });
        commands.push(`drone.moveFastForward(${clearance * 2});`);
        hold();
        position = { x: hoop.x + Math.sin(a) * clearance, y: hoop.y - Math.cos(a) * clearance };
      } else {
        move(target);
        if (step.action === 'deliver' && gates) {
          const required = pad?.requiredBalls ?? flight.ballCap;
          const moves = [gates.left, gates.right].map((gate, side) => {
            const angles = Object.entries(gate.drops ?? {}).map(([angle, n]) => ({ angle: Number(angle), n: Math.min(stock[side], n) }));
            if (gate.drops?.[gate.open] === undefined) angles.push({ angle: gate.open, n: stock[side] });
            return [{ angle: gate.closed, n: 0 }, ...angles];
          });
          const combinations = moves[0].flatMap(left => moves[1].map(right => [left, right]));
          const cost = (pair: typeof combinations[number]) => {
            const total = pair[0].n + pair[1].n;
            // Prefer the exact quantity, then the least overfill, while keeping both sides balanced.
            return (total < required ? 1000 + (required - total) * 100 : (total - required) * 100)
              + Math.abs(stock[0] - pair[0].n - stock[1] + pair[1].n);
          };
          combinations.sort((a, b) => cost(a) - cost(b));
          const selected = combinations[0];
          [gates.left, gates.right].forEach((gate, side) => {
            if (selected[side].n) commands.push(`drone.servoAngle(PORT${gate.port}, ${selected[side].angle});`);
            stock[side] -= selected[side].n;
          });
          commands.push('drone.wait(1600);', dualCommand(gates, 'closed'));
        }
        if (step.action === 'land' || step.action === 'reload') {
          commands.push('drone.autoLand();');
          airborne = false;
          launchSurface = pad?.height ?? 20;
          if (step.action === 'reload') stock = [rules.left, rules.right];
        }
      }
    }
    if (airborne) {
      commands.push('drone.autoLand();');
      launchSurface = flight.platforms.find(pad => Math.hypot(pad.x - position.x, pad.y - position.y) <= pad.r)?.height ?? 0;
    }
    bodies.push(`void missionK${key}() {\n${commands.map(command => '  ' + command).join('\n')}\n}`);
  }
  return `#include "DroneEasy.hpp"\n\nvoid setup() { drone.beginDefault(); }\n\nvoid loop() {\n${keys.map(key => `  drone.onKey${key}(missionK${key});`).join('\n')}\n}\n\n${bodies.join('\n\n')}\n`;
}
