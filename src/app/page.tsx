import './flight-journal.css';
import { PaperEdge, WeatherBreak } from '@/sections/FlightInk';
import { FlightIntro } from '@/sections/FlightIntro';
import { LandingMotion } from '@/motion/LandingMotion';
import { Header } from '@/sections/Header';
import { SceneLayer } from '@/scene/SceneLayer';
import { Hero, HeroBackdrop } from '@/sections/Hero';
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
      <SceneLayer>
        <main className="landing-home relative">
          <Stage><Hero /></Stage>
          <div className="paper-band paper-mist">
            <PaperEdge cut="cloud" />
            <LearningPaths />
          </div>
          <div className="into-night"><PaperEdge flip /></div>
          <div className="flight-night">
            <Lettering />
          </div>
          <WeatherBreak />
          <Showcase />
          <div className="paper-band paper-sand">
            <PaperEdge cut="deckle" />
            <ClubTimeline />
            <PaperEdge cut="cloud" flip />
          </div>
          <Field />
          <div className="paper-band paper-mist">
            <PaperEdge cut="ridge" />
            <Steps />
            <PaperEdge cut="cloud" flip />
          </div>
          <Closing />
        </main>
      </SceneLayer>
    </>
  );
}
