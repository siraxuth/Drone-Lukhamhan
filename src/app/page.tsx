import './flight-journal.css';
import { FlightIntro } from '@/sections/FlightIntro';
import { LandingMotion } from '@/motion/LandingMotion';
import { Header } from '@/sections/Header';
import { SceneLayer } from '@/scene/SceneLayer';
import { Hero, HeroBackdrop } from '@/sections/Hero';
import { LandingTrace } from '@/sections/LandingTrace';
import { LearningPaths } from '@/sections/LearningPaths';
import { Stage } from '@/sections/Stage';
import { Lettering } from '@/sections/Lettering';
import { Steps } from '@/sections/Steps';
import { Field } from '@/sections/Field';
import { Showcase } from '@/sections/Showcase';
import { ClubTimeline } from '@/sections/ClubTimeline';
import { Closing } from '@/sections/Closing';
import { Tour } from '@/components/Tour';
import { homeTour } from '@/lib/tours';

export const revalidate = 60;

export default function Home() {
  return (
    <>
      <FlightIntro />
      <LandingMotion />
      <Tour id="home" steps={homeTour} manual />
      <Header frame />
      <HeroBackdrop />
      <SceneLayer />
      <main className="landing-home relative">
        <Stage><Hero /></Stage>
        <LandingTrace trace="course"><LearningPaths /></LandingTrace>
        <LandingTrace trace="sweep" tone="rose"><Lettering /></LandingTrace>
        <LandingTrace trace="course" side="left" tone="violet"><Showcase /></LandingTrace>
        <LandingTrace trace="orbit"><ClubTimeline /></LandingTrace>
        <LandingTrace trace="sweep" side="left" tone="aqua"><Field /></LandingTrace>
        <LandingTrace trace="course" tone="violet"><Steps /></LandingTrace>
        <Closing />
      </main>
    </>
  );
}
