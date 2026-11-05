import React from 'react';
import { Composition } from 'remotion';
import { CHARACTER_SECONDS, HeroCharacter } from './compositions/HeroCharacter';
import { CHARACTER3D_SECONDS, HeroCharacter3D } from './compositions/HeroCharacter3D';
import { HeroMascot, MASCOT_SECONDS } from './compositions/HeroMascot';
import { FLYER_SECONDS, FlyerAnim } from './compositions/FlyerAnim';
import { HERO_SECONDS, HeroLoop } from './compositions/HeroLoop';
import { STORY_SECONDS, StoryEvent } from './compositions/StoryEvent';
import { DEMO_EVENT, eventSchema } from './lib/event';
import { AGENDA_HERO_SECONDS, AgendaHero } from './compositions/AgendaHero';
import { AGENDA_WALL_SECONDS, AgendaWall, DEMO_POSTERS, agendaWallSchema } from './compositions/AgendaWall';
import { AGENDA_PEGADA_SECONDS, AgendaPegada } from './compositions/AgendaPegada';
import { AGENDA_LASER_SECONDS, AgendaLaser } from './compositions/AgendaLaser';
import { AGENDA_BARAJA_SECONDS, AgendaBaraja } from './compositions/AgendaBaraja';
import { AGENDA_DARKROOM_SECONDS, AgendaDarkroom } from './compositions/AgendaDarkroom';
import { AGENDA_TAQUILLA_SECONDS, AgendaTaquilla } from './compositions/AgendaTaquilla';
import { AGENDA_MARQUESINA_SECONDS, AgendaMarquesina } from './compositions/AgendaMarquesina';
import { AGENDA_CELOSIA_SECONDS, AgendaCelosia } from './compositions/AgendaCelosia';
import { AGENDA_FAROLILLOS_SECONDS, AgendaFarolillos } from './compositions/AgendaFarolillos';
import { AGENDA_ZELLIGE_SECONDS, AgendaZellige } from './compositions/AgendaZellige';
import { DEMO_POSTERS as POSTERS, postersSchema } from './lib/poster';

const FPS = 30;

export const RemotionRoot: React.FC = () => (
  <>
    {/* Hero: bucle perfecto de 6 s. Vertical es el principal (móvil). */}
    <Composition
      id="HeroLoop"
      component={HeroLoop}
      durationInFrames={HERO_SECONDS * FPS}
      fps={FPS}
      width={1080}
      height={1920}
      defaultProps={{ grain: true }}
    />
    <Composition
      id="HeroLoopWide"
      component={HeroLoop}
      durationInFrames={HERO_SECONDS * FPS}
      fps={FPS}
      width={1920}
      height={1080}
      defaultProps={{ grain: true }}
    />

    {/* Héroe de /agenda: una pista por rama musical. Bucle de 6 s. */}
    <Composition id="AgendaHero" component={AgendaHero} durationInFrames={AGENDA_HERO_SECONDS * FPS} fps={FPS} width={1080} height={1920} />
    <Composition id="AgendaHeroWide" component={AgendaHero} durationInFrames={AGENDA_HERO_SECONDS * FPS} fps={FPS} width={1920} height={1080} />

    {/* Héroe de /agenda «Cartelera» (el que se usa): carteles pegados en la pared, travelling y neón. Bucle de 8 s. */}
    <Composition
      id="AgendaWall"
      component={AgendaWall}
      schema={agendaWallSchema}
      durationInFrames={AGENDA_WALL_SECONDS * FPS}
      fps={FPS}
      width={1080}
      height={1920}
      defaultProps={{ posters: DEMO_POSTERS }}
    />
    <Composition
      id="AgendaWallWide"
      component={AgendaWall}
      schema={agendaWallSchema}
      durationInFrames={AGENDA_WALL_SECONDS * FPS}
      fps={FPS}
      width={1920}
      height={1080}
      defaultProps={{ posters: DEMO_POSTERS }}
    />

    {/* Propuestas de héroe de /agenda (2026-10-26): «Pegada» (la cartelera viva), «Láser» (la pista), «Baraja»
        (las noches repartidas como cartas) y «Cuarto oscuro» (las fotos revelándose, 20 s y sin sobresaltos).
        Mismas props que AgendaWall. */}
    {(
      [
        ['AgendaPegada', AgendaPegada, AGENDA_PEGADA_SECONDS, 1080, 1920],
        ['AgendaPegadaWide', AgendaPegada, AGENDA_PEGADA_SECONDS, 1920, 1080],
        ['AgendaLaser', AgendaLaser, AGENDA_LASER_SECONDS, 1080, 1920],
        ['AgendaLaserWide', AgendaLaser, AGENDA_LASER_SECONDS, 1920, 1080],
        ['AgendaBaraja', AgendaBaraja, AGENDA_BARAJA_SECONDS, 1080, 1920],
        ['AgendaBarajaWide', AgendaBaraja, AGENDA_BARAJA_SECONDS, 1920, 1080],
        ['AgendaDarkroom', AgendaDarkroom, AGENDA_DARKROOM_SECONDS, 1080, 1920],
        ['AgendaDarkroomWide', AgendaDarkroom, AGENDA_DARKROOM_SECONDS, 1920, 1080],
        ['AgendaTaquilla', AgendaTaquilla, AGENDA_TAQUILLA_SECONDS, 1080, 1920],
        ['AgendaTaquillaWide', AgendaTaquilla, AGENDA_TAQUILLA_SECONDS, 1920, 1080],
        ['AgendaMarquesina', AgendaMarquesina, AGENDA_MARQUESINA_SECONDS, 1080, 1920],
        ['AgendaMarquesinaWide', AgendaMarquesina, AGENDA_MARQUESINA_SECONDS, 1920, 1080],
        ['AgendaCelosia', AgendaCelosia, AGENDA_CELOSIA_SECONDS, 1080, 1920],
        ['AgendaCelosiaWide', AgendaCelosia, AGENDA_CELOSIA_SECONDS, 1920, 1080],
        ['AgendaFarolillos', AgendaFarolillos, AGENDA_FAROLILLOS_SECONDS, 1080, 1920],
        ['AgendaFarolillosWide', AgendaFarolillos, AGENDA_FAROLILLOS_SECONDS, 1920, 1080],
        ['AgendaZellige', AgendaZellige, AGENDA_ZELLIGE_SECONDS, 1080, 1920],
        ['AgendaZelligeWide', AgendaZellige, AGENDA_ZELLIGE_SECONDS, 1920, 1080],
      ] as const
    ).map(([id, component, seconds, width, height]) => (
      <Composition
        key={id}
        id={id}
        component={component}
        schema={postersSchema}
        durationInFrames={seconds * FPS}
        fps={FPS}
        width={width}
        height={height}
        defaultProps={{ posters: POSTERS }}
      />
    ))}

    {/* Héroe con la mascota de Barullo (3D, cromo negro): bucle perfecto de 8 s, a sangre.
        Cuadrado para móvil y 21:9 para escritorio (824 de alto: H.264 4:2:0 exige pares). */}
    <Composition id="HeroCharacter" component={HeroMascot} durationInFrames={MASCOT_SECONDS * FPS} fps={FPS} width={1080} height={1080} />
    <Composition id="HeroCharacterWide" component={HeroMascot} durationInFrames={MASCOT_SECONDS * FPS} fps={FPS} width={1920} height={824} />

    {/* Personaje 3D anterior (retrato): rosa hyperpop y la prueba en cromo negro. */}
    {(
      [
        ['HeroCharacterPink', 'pink', 1080, 720],
        ['HeroCharacterPinkWide', 'pink', 1920, 1080],
        ['HeroCharacterHeadBlack', 'black', 1080, 720],
      ] as const
    ).map(([id, variant, width, height]) => (
      <Composition
        key={id}
        id={id}
        component={HeroCharacter3D}
        durationInFrames={CHARACTER3D_SECONDS * FPS}
        fps={FPS}
        width={width}
        height={height}
        defaultProps={{ variant }}
      />
    ))}

    {/* Versión vectorial (SVG) del personaje, de respaldo. */}
    <Composition
      id="HeroCharacterVector"
      component={HeroCharacter}
      durationInFrames={CHARACTER_SECONDS * FPS}
      fps={FPS}
      width={1080}
      height={720}
    />
    <Composition
      id="HeroCharacterVectorWide"
      component={HeroCharacter}
      durationInFrames={CHARACTER_SECONDS * FPS}
      fps={FPS}
      width={1920}
      height={1080}
    />

    {/* Plantillas de Instagram, parametrizadas por evento. */}
    <Composition
      id="StoryEvent"
      component={StoryEvent}
      schema={eventSchema}
      durationInFrames={STORY_SECONDS * FPS}
      fps={FPS}
      width={1080}
      height={1920}
      defaultProps={DEMO_EVENT}
    />
    <Composition
      id="FlyerAnim"
      component={FlyerAnim}
      schema={eventSchema}
      durationInFrames={FLYER_SECONDS * FPS}
      fps={FPS}
      width={1080}
      height={1080}
      defaultProps={DEMO_EVENT}
    />
  </>
);
