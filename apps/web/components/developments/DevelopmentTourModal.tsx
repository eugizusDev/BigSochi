'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  PROPERTY_CLASS_LABEL,
  PROPERTY_TYPE_LABEL,
  type DevelopmentWithDeveloper,
} from '@bigsochi/domain';
import { architectureFor, MODEL_LEVEL } from '../../lib/developmentArchitecture';
import { loadPlan } from '../../lib/developmentPlans';
import { mountDevelopmentTour, type TourController } from '../../lib/developmentTourScene';
import { useModalFocus } from '../../lib/useModalFocus';
import { TourDossier } from './TourDossier';
import './development-tour.css';

export type DevelopmentTourModalProps = {
  readonly development: DevelopmentWithDeveloper;
  readonly onClose: () => void;
};

function formatHour(hour: number): string {
  const whole = Math.floor(hour);
  const mins = Math.round((hour - whole) * 60);
  return `${String(whole).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function DevelopmentTourModal({ development: d, onClose }: DevelopmentTourModalProps) {
  // Stable identity: the scene is rebuilt whenever this object changes.
  const arch = useMemo(() => architectureFor(d.slug), [d.slug]);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<TourController | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const [activeStop, setActiveStop] = useState(0);
  const [autoTour, setAutoTour] = useState(false);
  const [sunHour, setSunHour] = useState(14.5);
  // The slider works before the model has loaded.
  const sunHourRef = useRef(sunHour);
  const [webglError, setWebglError] = useState(false);
  const [dossierOpen, setDossierOpen] = useState(true);
  useModalFocus(dialogRef, closeRef);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !arch) return;

    // A fresh canvas per mount: dispose() gives its WebGL context back for good.
    const canvas = document.createElement('canvas');
    canvas.className = 'dev-tour__canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${MODEL_LEVEL[arch.level].label}: ${d.name}`);
    stage.append(canvas);

    let ctrl: TourController | null = null;
    let closed = false;
    const start = async () => {
      try {
        const plan = await loadPlan(arch.slug);
        if (closed) return;
        ctrl = mountDevelopmentTour(canvas, arch, plan, {
          onStopChange: setActiveStop,
          onAutoTourChange: setAutoTour,
        });
        ctrl.setSunHour(sunHourRef.current);
        controllerRef.current = ctrl;
        setWebglError(false);

        // Start gentle auto-tour only when user does not prefer reduced motion.
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (!reduced) ctrl.setAutoTour(true);
      } catch {
        if (!closed) setWebglError(true);
      }
    };
    void start();

    // Follows the window and the data panel being shown or hidden.
    const observer = new ResizeObserver(() => ctrl?.resize());
    observer.observe(stage);

    return () => {
      closed = true;
      observer.disconnect();
      ctrl?.dispose();
      canvas.remove();
      controllerRef.current = null;
    };
  }, [arch, d.name]);

  useEffect(() => {
    if (!arch) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.target instanceof HTMLInputElement) {
        return; // arrows move the sun slider, not the tour
      } else if (e.key === 'ArrowRight') {
        const next = (activeStop + 1) % arch.tourStops.length;
        controllerRef.current?.flyToStop(next);
      } else if (e.key === 'ArrowLeft') {
        const prev = (activeStop - 1 + arch.tourStops.length) % arch.tourStops.length;
        controllerRef.current?.flyToStop(prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [arch, activeStop, onClose]);

  if (!arch) {
    return null;
  }

  const currentStop = arch.tourStops[activeStop] ?? arch.tourStops[0];
  const handleStopSelect = (index: number) => {
    controllerRef.current?.setAutoTour(false);
    controllerRef.current?.flyToStop(index);
  };

  const handleSunChange = (val: number) => {
    sunHourRef.current = val;
    setSunHour(val);
    controllerRef.current?.setSunHour(val);
  };

  const toggleAutoTour = () => {
    const next = !autoTour;
    controllerRef.current?.setAutoTour(next);
  };

  // Portalled to <body>: the page wrapper is its own stacking context, so from
  // inside it no z-index can rise above the sticky site header.
  return createPortal(
    <div
      ref={dialogRef}
      className="dev-tour-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dev-tour-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`dev-tour${dossierOpen ? '' : ' dev-tour--wide'}`}>
        <div className="dev-tour__stage">
          {webglError ? (
            <div className="dev-tour__fallback">
              <p>3D-модель не открылась в этом браузере. Данные об объекте доступны рядом.</p>
            </div>
          ) : (
            <div ref={stageRef} className="dev-tour__viewport" />
          )}

          <header className="dev-tour__topbar">
            <div className="dev-tour__heading">
              <span className="dev-tour__eyebrow">
                {MODEL_LEVEL[arch.level].label} · {PROPERTY_CLASS_LABEL[d.propertyClass]} · {PROPERTY_TYPE_LABEL[d.propertyType]}
              </span>
              <h2 id="dev-tour-title" className="dev-tour__title">
                {d.name}
              </h2>
              <p className="dev-tour__sub">
                {d.developerName}
              </p>
            </div>

            <div className="dev-tour__top-actions">
              <button
                type="button"
                className="dev-tour__pill"
                aria-expanded={dossierOpen}
                onClick={() => setDossierOpen((v) => !v)}
              >
                {dossierOpen ? 'Скрыть данные' : 'Данные'}
              </button>
              <button
                ref={closeRef}
                type="button"
                className="dev-tour__close"
                aria-label="Закрыть 3D-тур"
                onClick={onClose}
              >
                ✕
              </button>
            </div>
          </header>

          <footer className="dev-tour__controls">
            {currentStop && (
              <div className="dev-tour__caption" aria-live="polite">
                <strong>
                  {activeStop + 1}/{arch.tourStops.length} · {currentStop.label}
                </strong>
                <span>{currentStop.caption}</span>
              </div>
            )}
            <div className="dev-tour__stops" role="group" aria-label="Точки 3D-тура">
              {arch.tourStops.map((stop, idx) => (
                <button
                  key={stop.id}
                  type="button"
                  aria-pressed={activeStop === idx}
                  className={`dev-tour__stop${activeStop === idx ? ' dev-tour__stop--active' : ''}`}
                  onClick={() => handleStopSelect(idx)}
                >
                  <span>{idx + 1}</span> {stop.label}
                </button>
              ))}
            </div>

            <div className="dev-tour__tools">
              <button
                type="button"
                className={`dev-tour__play${autoTour ? ' dev-tour__play--on' : ''}`}
                aria-pressed={autoTour}
                onClick={toggleAutoTour}
              >
                {autoTour ? 'Пауза тура' : 'Автотур 360°'}
              </button>

              <label className="dev-tour__sun">
                <span>Солнце {formatHour(sunHour)}</span>
                <input
                  type="range"
                  min={7}
                  max={21}
                  step={0.25}
                  value={sunHour}
                  onChange={(e) => handleSunChange(Number(e.target.value))}
                  aria-label="Время суток"
                />
              </label>
            </div>
          </footer>
        </div>

        {dossierOpen && <TourDossier development={d} />}
      </div>
    </div>,
    document.body,
  );
}
