import { Icon } from '../../../components/Icon';
import { ACCENTS, FONT_SCALES, useAppearance } from '../../../stores/appearance';
import { SettingsHeader } from './SettingsShell';

export function AppearanceTab() {
  const { accent, theme, customColor, fontScale, setAccent, setTheme, setCustomColor, setFontScale, reset } = useAppearance();
  return (
    <>
      <SettingsHeader title="Apariencia" action={<button className="btn-secondary btn-sm" onClick={reset}><Icon name="history" size={18} />Restablecer</button>}>Los cambios se ven al instante y se guardan en este dispositivo.</SettingsHeader>
      <section className="card settings-card">
        <h2>Tema</h2>
        <div className="choice-grid" role="radiogroup" aria-label="Tema">
          <button role="radio" aria-checked={theme === 'dark'} className="choice" onClick={() => setTheme('dark')}><Icon name="dark_mode" />Oscuro</button>
          <button role="radio" aria-checked={theme === 'light'} className="choice" onClick={() => setTheme('light')}><Icon name="light_mode" />Claro</button>
        </div>
      </section>
      <section className="card settings-card">
        <h2>Color de acento</h2>
        <div className="choice-grid choice-four" role="radiogroup" aria-label="Color de acento">
          {ACCENTS.map((a) => <button key={a.id} role="radio" aria-checked={accent === a.id} className="choice" onClick={() => setAccent(a.id)}><span className="swatch" style={{ background: a.color }} />{a.label}</button>)}
          <button role="radio" aria-checked={accent === 'custom'} className="choice" onClick={() => setAccent('custom')}><Icon name="tune" />Personalizado</button>
        </div>
        {accent === 'custom' && <label className="custom-color"><input type="color" value={customColor} aria-label="Elegir color" onChange={(e) => setCustomColor(e.target.value)} /><span>{customColor.toUpperCase()}</span><small>Lo aclaramos u oscurecemos si hace falta para que se lea bien.</small></label>}
      </section>
      <section className="card settings-card">
        <h2 className="flex justify-between">Tamaño del texto<output className="tag tag-accent">{Math.round(fontScale * 100)} %</output></h2>
        <input type="range" aria-label="Tamaño del texto" min={0} max={FONT_SCALES.length - 1} step={1} value={FONT_SCALES.findIndex((s) => s === fontScale)} aria-valuetext={`${Math.round(fontScale * 100)} %`} onChange={(e) => setFontScale(FONT_SCALES[Number(e.target.value)]!)} />
        <div className="flex justify-between text-xs text-fg-subtle"><span>90 %</span><span>120 %</span></div>
      </section>
      <section className="card settings-card">
        <h2>Vista previa</h2>
        <div className="card-inset"><strong>Una conversación más cerca</strong><p className="mt-1">Así se verá el texto con el tema y el color elegidos. <span className="mention">@Lucía</span></p><button className="btn-primary mt-3" tabIndex={-1}>Responder</button></div>
      </section>
    </>
  );
}
