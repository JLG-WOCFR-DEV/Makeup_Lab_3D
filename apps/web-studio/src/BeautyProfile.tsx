import { useId, useState } from 'react';
import { Crosshair, UserRound } from 'lucide-react';
import { parseFaceProfile, type FaceProfile } from '../../../packages/domain/src/face-profile';
import {
  adviceFor,
  BEAUTY_QUESTIONS,
  canPractise,
  choiceLabel,
  practiceFace,
  preferredBeautyProfile,
  rememberBeautyProfile,
  type BeautyAdvice,
  type BeautyAnswers,
} from './beauty-profile';
import './beauty-profile.css';

/** Visage d'avant l'exercice. Hors du composant : il survit au changement d'étape, et ne vaut que si l'exercice est encore affiché. */
let practice: { before: FaceProfile; applied: string } | null = null;
const STEP_NAMES = { sculpt: 'Sculpter', eyes: 'Yeux', lips: 'Lèvres' } as const;

/**
 * « Mon profil beauté » (beauty-profile-v1) : cinq questions, puis les conseils de l'étape ouverte. À l'étape Styles,
 * les conseils de toutes les étapes. Rien n'est posé ni changé sans un appui.
 */
export default function BeautyProfile({
  step,
  ready,
  shown,
  onShow,
  faceProfile,
  onFace,
}: {
  step: string;
  ready: boolean;
  /** Conseil dessiné sur le visage. */
  shown: string | null;
  onShow: (advice: BeautyAdvice | null) => void;
  faceProfile: FaceProfile;
  onFace: (profile: FaceProfile) => void;
}) {
  const [answers, setAnswers] = useState<BeautyAnswers>(preferredBeautyProfile),
    [editing, setEditing] = useState(false),
    [open, setOpen] = useState(false),
    practising = practice?.applied === JSON.stringify(faceProfile),
    name = useId(),
    answered = BEAUTY_QUESTIONS.filter(({ id }) => answers[id]),
    everywhere = step === 'styles',
    advices = adviceFor(answers, everywhere ? undefined : step);
  const answer = (id: (typeof BEAUTY_QUESTIONS)[number]['id'], choice: string | undefined) => {
    const next = { ...answers };
    if (choice) next[id] = choice;
    else delete next[id];
    setAnswers(next);
    // La première réponse ne referme pas les questions.
    setEditing(true);
    rememberBeautyProfile(next);
    onShow(null);
  };
  const practise = () => {
    if (practising && practice) {
      onFace(practice.before);
      practice = null;
      return;
    }
    const next = parseFaceProfile(practiceFace(faceProfile, answers));
    practice = { before: faceProfile, applied: JSON.stringify(next) };
    onFace(next);
  };
  return (
    <details
      className="beauty-profile"
      open={open}
      onToggle={event => setOpen(event.currentTarget.open)}
      onKeyDown={event => event.stopPropagation()}
    >
      <summary>
        <UserRound size={16} aria-hidden="true" />
        <span>
          Mon profil beauté
          <small>
            {!answered.length
              ? 'Des conseils pour vos traits'
              : advices.length
                ? `${advices.length} conseil${advices.length > 1 ? 's' : ''} ${everywhere ? 'pour vos traits' : 'pour cette étape'}`
                : 'Rien de particulier à cette étape'}
          </small>
        </span>
      </summary>
      {open && (editing || !answered.length) ? (
        <div className="beauty-questions">
          <p className="microcopy">
            Cinq questions sur vos traits. Passez celles dont vous n’êtes pas sûr. Vos réponses restent sur cet
            appareil.
          </p>
          {BEAUTY_QUESTIONS.map(({ id, label, tell, choices }) => (
            <fieldset key={id}>
              <legend>{label}</legend>
              <p className="microcopy">{tell}</p>
              {choices.map(choice => (
                <label key={choice.id} className="beauty-choice">
                  <input
                    type="radio"
                    name={`${name}-${id}`}
                    checked={answers[id] === choice.id}
                    onChange={() => answer(id, choice.id)}
                  />
                  <span>
                    {choice.label}
                    <small>{choice.tell}</small>
                  </span>
                </label>
              ))}
              <label className="beauty-choice">
                <input
                  type="radio"
                  name={`${name}-${id}`}
                  checked={!answers[id]}
                  onChange={() => answer(id, undefined)}
                />
                <span>Je ne sais pas</span>
              </label>
            </fieldset>
          ))}
          <button
            type="button"
            className="hair-salon-open"
            disabled={!answered.length}
            onClick={() => setEditing(false)}
          >
            Voir mes conseils
          </button>
        </div>
      ) : (
        open && (
          <>
            <p className="microcopy">
              {answered.map(({ id }) => choiceLabel(id, answers[id]!)).join(' · ')}. Ce sont des repères, pas des
              règles.
            </p>
            {!advices.length && (
              <p className="microcopy">
                {everywhere
                  ? 'Aucun conseil particulier pour ces traits : tous les placements classiques conviennent.'
                  : 'Pour vos traits, le placement classique convient ici.'}
              </p>
            )}
            {advices.map(advice => (
              <article key={advice.id} data-advice={advice.id}>
                <h3>
                  {advice.title}
                  <small>
                    {everywhere ? `${STEP_NAMES[advice.step]} · ` : ''}
                    {choiceLabel(advice.question, advice.choice)}
                  </small>
                </h3>
                <dl>
                  <dt>Où</dt>
                  <dd>{advice.where}</dd>
                  <dt>Comment</dt>
                  <dd>{advice.how}</dd>
                  <dt>Pourquoi</dt>
                  <dd>{advice.why}</dd>
                </dl>
                <div className="beauty-actions">
                  <button
                    type="button"
                    className="hair-salon-open"
                    disabled={!ready}
                    aria-pressed={shown === advice.id}
                    onClick={() => onShow(shown === advice.id ? null : advice)}
                  >
                    <Crosshair size={16} aria-hidden="true" />
                    {shown === advice.id ? 'Masquer' : 'Montrer où'}
                  </button>
                  <a href={advice.source.url} target="_blank" rel="noreferrer">
                    Source : {advice.source.label}
                  </a>
                </div>
              </article>
            ))}
            <div className="beauty-actions">
              {(practising || canPractise(answers)) && (
                <button type="button" className="hair-salon-open" disabled={!ready} onClick={practise}>
                  {practising ? 'Rendre le visage d’avant' : 'Donner ces traits au visage'}
                </button>
              )}
              <button type="button" className="hair-salon-open" onClick={() => setEditing(true)}>
                Modifier mes réponses
              </button>
            </div>
            {(practising || canPractise(answers)) && (
              <p className="microcopy">
                Pour vous exercer sur un visage qui vous ressemble un peu plus. Le maquillage suit ; ce n’est pas un
                portrait.
              </p>
            )}
          </>
        )
      )}
    </details>
  );
}
