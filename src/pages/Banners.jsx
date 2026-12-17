import { useCallback, useEffect, useRef, useState } from 'react'
import PageHeader from '../components/PageHeader'
import { supabase } from '../lib/supabase'

// ─── helpers ────────────────────────────────────────────────────────────────

function estadoBanner(b) {
  const ahora = new Date()
  if (!b.activo) return 'inactivo'
  if (b.fecha_inicio && new Date(b.fecha_inicio) > ahora) return 'programado'
  if (b.fecha_fin && new Date(b.fecha_fin) < ahora) return 'vencido'
  return 'activo'
}

function BadgeEstado({ banner }) {
  const e = estadoBanner(banner)
  const map = {
    activo:     'bg-green-50 text-green-700',
    inactivo:   'bg-slate-100 text-slate-500',
    programado: 'bg-blue-50 text-blue-700',
    vencido:    'bg-orange-50 text-orange-700',
  }
  const labels = { activo: 'Activo', inactivo: 'Inactivo', programado: 'Programado', vencido: 'Vencido' }
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${map[e]}`}>
      {labels[e]}
    </span>
  )
}

function Toast({ msg, onDone }) {
  useEffect(() => { const t = setTimeout(onDone, 3000); return () => clearTimeout(t) }, [onDone])
  const isErr = msg.startsWith('❌')
  return (
    <div className={`fixed bottom-6 right-4 z-50 max-w-xs rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${isErr ? 'border-red-200 bg-red-50 text-red-800' : 'border-green-200 bg-green-50 text-green-800'}`}>
      {msg}
    </div>
  )
}

const ENLACES_RAPIDOS = [
  { label: 'Catálogo — iPhone',     value: '/catalogo/iphone' },
  { label: 'Catálogo — Accesorios', value: '/catalogo/accesorios' },
  { label: 'Catálogo — Samsung',    value: '/catalogo/samsung' },
  { label: 'Catálogo — Fundas',     value: '/catalogo/fundas' },
  { label: 'Inicio',                value: '/' },
]

const BUCKET = 'assets'
const FOLDER = 'banners'
const MAX_BYTES = 2 * 1024 * 1024
const REC_DESKTOP = { w: 1440, h: 560 }
const REC_MOBILE  = { w: 800,  h: 900 }

// Idéntico al objeto TAMANOS de matcell-web/src/components/home/Hero.jsx
const TAMANOS = {
  pequeno: { label: 'Pequeño', fs: 13, fsMobile: 11, py: 8,  px: 16, pyM: 7,  pxM: 14 },
  mediano: { label: 'Mediano', fs: 16, fsMobile: 14, py: 14, px: 32, pyM: 12, pxM: 24 },
  grande:  { label: 'Grande',  fs: 20, fsMobile: 18, py: 14, px: 30, pyM: 12, pxM: 22 },
}
// Anchos de referencia: hero ocupa 90vh ≈ 580px a 645px de pantalla (portátil típico)
const REF_W_DESKTOP = 1440
const REF_W_MOBILE  = 390

const COLORES_RAPIDOS = ['#FF2D00', '#000000', '#FFFFFF']

const ATAJOS = [
  { label: '↖', x: 12, y: 15 }, { label: '↑', x: 50, y: 15 }, { label: '↗', x: 88, y: 15 },
  { label: '←', x: 12, y: 50 }, { label: '·', x: 50, y: 50 }, { label: '→', x: 88, y: 50 },
  { label: '↙', x: 12, y: 85 }, { label: '↓', x: 50, y: 85 }, { label: '↘', x: 88, y: 85 },
]

function isHex(v) { return /^#[0-9A-Fa-f]{6}$/.test(v) }

function unique(e) {
  const ts = new Date().toISOString().replace(/[:.]/g, '-')
  return `${FOLDER}/${ts}.${e}`
}
function ext(file) { return file.name.split('.').pop().toLowerCase() }

async function medidas(file) {
  return new Promise((res) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); res({ w: img.naturalWidth, h: img.naturalHeight }) }
    img.onerror = () => { URL.revokeObjectURL(url); res(null) }
    img.src = url
  })
}

// ─── ImagePicker ────────────────────────────────────────────────────────────

function ImagePicker({ label, rec, warnKB, url, onChange }) {
  const [local, setLocal] = useState(null)
  const [warn, setWarn]   = useState('')
  const [err, setErr]     = useState('')
  const inp = useRef()

  async function pick(file) {
    setWarn(''); setErr('')
    if (!file) return
    const e = ext(file)
    if (!['jpg','jpeg','png','webp'].includes(e)) { setErr('Solo JPG, PNG o WebP.'); return }
    if (file.size > MAX_BYTES) { setErr('El archivo supera 2 MB.'); return }
    const preview = URL.createObjectURL(file)
    const dims = await medidas(file)
    const warnings = []
    if (file.size > warnKB * 1024) warnings.push(`Pesa ${(file.size/1024).toFixed(0)} KB (recomendado < ${warnKB} KB).`)
    if (dims) {
      const dw = Math.abs(dims.w - rec.w), dh = Math.abs(dims.h - rec.h)
      if (dw > 100 || dh > 100) warnings.push(`Medidas: ${dims.w}×${dims.h}px (recomendado ${rec.w}×${rec.h}px).`)
    }
    setWarn(warnings.join(' '))
    setLocal({ file, preview, dims })
    onChange({ file, preview, dims })
  }

  const preview = local?.preview || url
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-slate-700">{label}</label>
      <p className="text-xs text-slate-400">Recomendado {rec.w}×{rec.h}px · JPG, PNG o WebP · máx. 2 MB</p>
      {preview && (
        <img src={preview} alt="" className="h-24 w-full rounded-lg border border-slate-200 object-contain bg-slate-50" />
      )}
      {local?.dims && (
        <p className="text-xs text-slate-500">Medidas reales: {local.dims.w}×{local.dims.h}px</p>
      )}
      {warn && <p className="rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-700">{warn}</p>}
      {err  && <p className="text-xs text-red-600">{err}</p>}
      <button type="button" onClick={() => inp.current.click()}
        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50">
        {preview ? 'Cambiar imagen' : 'Seleccionar imagen'}
      </button>
      <input ref={inp} type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        className="hidden" onChange={e => pick(e.target.files[0])} />
    </div>
  )
}

// ─── DraggablePreview ────────────────────────────────────────────────────────

function DraggablePreview({ imageUrl, textoAlt, textBoton, x, y, onMove, mode, tamano, colorFondo, colorTexto }) {
  const containerRef = useRef()
  const dragging = useRef(false)
  const [verCompleta, setVerCompleta] = useState(false)

  const isMobile = mode === 'mobile'
  const t = TAMANOS[tamano] || TAMANOS.mediano
  const REF_W = isMobile ? REF_W_MOBILE : REF_W_DESKTOP
  const fs  = isMobile ? t.fsMobile : t.fs
  const py  = isMobile ? t.pyM      : t.py
  const px  = isMobile ? t.pxM      : t.px

  function clamp(v) { return Math.min(100, Math.max(0, v)) }

  function getPercent(e) {
    const rect = containerRef.current.getBoundingClientRect()
    return {
      x: clamp((e.clientX - rect.left) / rect.width * 100),
      y: clamp((e.clientY - rect.top)  / rect.height * 100),
    }
  }

  function onPointerDown(e) {
    e.preventDefault()
    dragging.current = true
    containerRef.current.setPointerCapture(e.pointerId)
    onMove(getPercent(e))
  }

  function onPointerMove(e) {
    if (!dragging.current) return
    onMove(getPercent(e))
  }

  function onPointerUp() { dragging.current = false }

  // Proporciones reales de la tienda (height: 90vh, referencia 645px de pantalla → ≈580px)
  const aspectRatio = isMobile ? '390/700' : '1440/580'

  return (
    <div className="space-y-1">
      <div
        ref={containerRef}
        className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-900 cursor-crosshair select-none touch-none w-full"
        style={{ aspectRatio, containerType: 'inline-size' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {imageUrl
          ? <img
              src={imageUrl}
              alt={textoAlt}
              className="absolute inset-0 h-full w-full pointer-events-none"
              style={{ objectFit: verCompleta ? 'contain' : 'cover', objectPosition: 'center top' }}
            />
          : <div className="absolute inset-0 flex items-center justify-center text-slate-500 text-xs pointer-events-none">Sin imagen</div>
        }
        {textBoton && !verCompleta && (
          <div
            className="absolute pointer-events-none"
            style={{ left: `${x}%`, top: `${y}%`, transform: `translate(-${x}%, -${y}%)` }}
          >
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: `${(fs / REF_W * 100).toFixed(4)}cqw`,
              padding: `${(py / REF_W * 100).toFixed(4)}cqw ${(px / REF_W * 100).toFixed(4)}cqw`,
              backgroundColor: isHex(colorFondo) ? colorFondo : '#FF2D00',
              color: isHex(colorTexto) ? colorTexto : '#FFFFFF',
              borderRadius: 8,
              fontWeight: 700,
              whiteSpace: 'nowrap',
            }}>
              {textBoton}
            </span>
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={() => setVerCompleta(v => !v)}
        className="text-xs text-slate-400 hover:text-slate-700 underline"
      >
        {verCompleta ? 'Volver a vista recortada' : 'Ver imagen completa'}
      </button>
    </div>
  )
}

function AtajosGrid({ onAtajo, onReset }) {
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-3 gap-1">
        {ATAJOS.map((a) => (
          <button key={`${a.x}-${a.y}`} type="button"
            onClick={() => onAtajo(a.x, a.y)}
            className="rounded border border-slate-200 py-1 text-sm text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            title={`x=${a.x}% y=${a.y}%`}>
            {a.label}
          </button>
        ))}
      </div>
      <button type="button" onClick={onReset}
        className="w-full rounded border border-slate-200 py-1 text-xs text-slate-400 hover:bg-slate-50">
        Restablecer posición (8, 85)
      </button>
    </div>
  )
}

// ─── ColorPicker ─────────────────────────────────────────────────────────────

function ColorPicker({ label, value, onChange }) {
  const [inputVal, setInputVal] = useState(value)
  const [err, setErr] = useState('')

  // Sync cuando el valor cambia externamente (p.ej. al cargar un banner para editar)
  useEffect(() => { setInputVal(value) }, [value])

  function selectRapido(c) {
    setErr('')
    setInputVal(c)
    onChange(c)
  }

  function handleCustom(v) {
    setInputVal(v)
    if (v === '') { setErr(''); return }
    if (isHex(v)) { setErr(''); onChange(v) }
    else setErr('Formato inválido (ej. #FF2D00)')
  }

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-slate-700">{label}</label>
      <div className="flex flex-wrap items-center gap-2">
        {COLORES_RAPIDOS.map(c => (
          <button key={c} type="button" onClick={() => selectRapido(c)} title={c}
            className="h-7 w-7 shrink-0 rounded-full transition-transform hover:scale-110"
            style={{
              backgroundColor: c,
              outline: value === c ? '3px solid #3b82f6' : '2px solid #e2e8f0',
              outlineOffset: value === c ? '2px' : '0px',
            }}
          />
        ))}
        <input
          value={inputVal}
          onChange={e => handleCustom(e.target.value)}
          className="w-24 shrink-0 rounded-lg border border-slate-300 px-2 py-1 text-xs outline-none focus:border-brand-500"
        />
        {isHex(inputVal) && inputVal !== value && (
          <span className="h-6 w-6 shrink-0 rounded-full border border-slate-200"
            style={{ backgroundColor: inputVal }} />
        )}
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  )
}

// ─── Formulario ──────────────────────────────────────────────────────────────

const FORM_VACIO = {
  nombre: '', texto_alternativo: '', enlace: '', texto_boton: '',
  fecha_inicio: '', fecha_fin: '',
  imagen_desktop_url: '', imagen_mobile_url: '',
  activo: true,
  boton_x_desktop: 8, boton_y_desktop: 85,
  boton_x_mobile: 8,  boton_y_mobile: 85,
  boton_tamano: 'mediano',
  boton_color_fondo: '#FF2D00',
  boton_color_texto: '#FFFFFF',
  _enlaceMode: 'quick', _customEnlace: '',
  _desktop: null, _mobile: null,
}

function BannerForm({ initial, onSave, onCancel, saving }) {
  const [f, setF] = useState(() => {
    if (!initial) return { ...FORM_VACIO }
    const enlaceRapido = ENLACES_RAPIDOS.find(e => e.value === initial.enlace)
    return {
      ...FORM_VACIO, ...initial,
      boton_x_desktop: initial.boton_x_desktop ?? 8,
      boton_y_desktop: initial.boton_y_desktop ?? 85,
      boton_x_mobile:  initial.boton_x_mobile  ?? 8,
      boton_y_mobile:  initial.boton_y_mobile  ?? 85,
      boton_tamano:    initial.boton_tamano    || 'mediano',
      boton_color_fondo: initial.boton_color_fondo || '#FF2D00',
      boton_color_texto: initial.boton_color_texto || '#FFFFFF',
      fecha_inicio: initial.fecha_inicio ? initial.fecha_inicio.slice(0,16) : '',
      fecha_fin:    initial.fecha_fin    ? initial.fecha_fin.slice(0,16)    : '',
      _enlaceMode: enlaceRapido ? 'quick' : 'custom',
      _customEnlace: enlaceRapido ? '' : (initial.enlace || ''),
      _desktop: null, _mobile: null,
    }
  })

  function set(k, v) { setF(p => ({ ...p, [k]: v })) }

  const enlaceEfectivo = f._enlaceMode === 'quick' ? f.enlace : f._customEnlace
  const desktopPreview = f._desktop?.preview || f.imagen_desktop_url
  const mobilePreview  = f._mobile?.preview  || f.imagen_mobile_url

  function handleSubmit(e) {
    e.preventDefault()
    const colorFondo = isHex(f.boton_color_fondo) ? f.boton_color_fondo : '#FF2D00'
    const colorTexto = isHex(f.boton_color_texto) ? f.boton_color_texto : '#FFFFFF'
    onSave({
      nombre:              f.nombre.trim(),
      texto_alternativo:   f.texto_alternativo.trim(),
      enlace:              enlaceEfectivo.trim(),
      texto_boton:         f.texto_boton.trim(),
      fecha_inicio:        f.fecha_inicio || null,
      fecha_fin:           f.fecha_fin    || null,
      activo:              f.activo,
      imagen_desktop_url:  f.imagen_desktop_url,
      imagen_mobile_url:   f.imagen_mobile_url,
      boton_x_desktop:     f.boton_x_desktop,
      boton_y_desktop:     f.boton_y_desktop,
      boton_x_mobile:      f.boton_x_mobile,
      boton_y_mobile:      f.boton_y_mobile,
      boton_tamano:        f.boton_tamano,
      boton_color_fondo:   colorFondo,
      boton_color_texto:   colorTexto,
      _desktop:            f._desktop,
      _mobile:             f._mobile,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Nombre */}
      <div>
        <label className="block text-sm font-medium text-slate-700">Nombre interno *</label>
        <input required value={f.nombre} onChange={e => set('nombre', e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          placeholder="Ej. Promo iPhone 15 — diciembre" />
      </div>

      {/* Imágenes */}
      <ImagePicker label="Imagen computador *" rec={REC_DESKTOP} warnKB={300}
        url={f.imagen_desktop_url}
        onChange={v => setF(p => ({ ...p, _desktop: v }))} />
      <ImagePicker label="Imagen celular *" rec={REC_MOBILE} warnKB={150}
        url={f.imagen_mobile_url}
        onChange={v => setF(p => ({ ...p, _mobile: v }))} />

      {/* Texto alternativo */}
      <div>
        <label className="block text-sm font-medium text-slate-700">Texto alternativo (accesibilidad)</label>
        <input value={f.texto_alternativo} onChange={e => set('texto_alternativo', e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          placeholder="Ej. Promoción iPhone 15 diciembre" />
      </div>

      {/* Enlace */}
      <div className="space-y-2">
        <label className="block text-sm font-medium text-slate-700">Enlace del banner</label>
        <div className="flex gap-2">
          <button type="button" onClick={() => set('_enlaceMode','quick')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${f._enlaceMode==='quick' ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
            Opción rápida
          </button>
          <button type="button" onClick={() => set('_enlaceMode','custom')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${f._enlaceMode==='custom' ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
            URL propia
          </button>
        </div>
        {f._enlaceMode === 'quick' ? (
          <select value={f.enlace} onChange={e => set('enlace', e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500">
            <option value="">Sin enlace</option>
            {ENLACES_RAPIDOS.map(e => (
              <option key={e.value} value={e.value}>{e.label} ({e.value})</option>
            ))}
          </select>
        ) : (
          <input value={f._customEnlace} onChange={e => set('_customEnlace', e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            placeholder="/catalogo/samsung o https://..." />
        )}
      </div>

      {/* Texto botón */}
      <div>
        <label className="block text-sm font-medium text-slate-700">Texto del botón <span className="text-slate-400 font-normal">(opcional)</span></label>
        <input value={f.texto_boton} onChange={e => set('texto_boton', e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          placeholder="Ej. Ver oferta · si está vacío no aparece botón" />
      </div>

      {/* Tamaño del botón */}
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1.5">Tamaño del botón</label>
        <div className="flex gap-2">
          {Object.entries(TAMANOS).map(([k, t]) => (
            <button key={k} type="button" onClick={() => set('boton_tamano', k)}
              className={`flex-1 rounded-lg border py-1.5 text-xs font-medium ${f.boton_tamano === k ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Colores */}
      <div className="space-y-3">
        <ColorPicker label="Color del botón" value={f.boton_color_fondo}
          onChange={v => set('boton_color_fondo', v)} />
        <ColorPicker label="Color del texto" value={f.boton_color_texto}
          onChange={v => set('boton_color_texto', v)} />
      </div>

      {/* Vistas previas arrastrables */}
      {(desktopPreview || mobilePreview) && (
        <div className="space-y-5">
          {/* Desktop */}
          {desktopPreview && (
            <div className="rounded-xl border border-slate-200 p-3 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">🖥 Computador — arrastra el botón</p>
              <DraggablePreview
                imageUrl={desktopPreview}
                textoAlt={f.texto_alternativo}
                textBoton={f.texto_boton}
                x={f.boton_x_desktop}
                y={f.boton_y_desktop}
                mode="desktop"
                tamano={f.boton_tamano}
                colorFondo={f.boton_color_fondo}
                colorTexto={f.boton_color_texto}
                onMove={({ x, y }) => setF(p => ({ ...p, boton_x_desktop: +x.toFixed(1), boton_y_desktop: +y.toFixed(1) }))}
              />
              <AtajosGrid
                onAtajo={(x, y) => setF(p => ({ ...p, boton_x_desktop: x, boton_y_desktop: y }))}
                onReset={() => setF(p => ({ ...p, boton_x_desktop: 8, boton_y_desktop: 85 }))}
              />
              <p className="text-xs text-slate-400 text-right">x={f.boton_x_desktop}% y={f.boton_y_desktop}%</p>
              <p className="text-xs text-slate-300 italic">En pantallas más altas la tienda recorta un poco más los lados.</p>
            </div>
          )}

          {/* Mobile */}
          {mobilePreview && (
            <div className="rounded-xl border border-slate-200 p-3 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">📱 Celular — arrastra el botón</p>
              <div className="flex justify-center">
                <div className="w-48">
                  <DraggablePreview
                    imageUrl={mobilePreview}
                    textoAlt={f.texto_alternativo}
                    textBoton={f.texto_boton}
                    x={f.boton_x_mobile}
                    y={f.boton_y_mobile}
                    mode="mobile"
                    tamano={f.boton_tamano}
                    colorFondo={f.boton_color_fondo}
                    colorTexto={f.boton_color_texto}
                    onMove={({ x, y }) => setF(p => ({ ...p, boton_x_mobile: +x.toFixed(1), boton_y_mobile: +y.toFixed(1) }))}
                  />
                </div>
              </div>
              <AtajosGrid
                onAtajo={(x, y) => setF(p => ({ ...p, boton_x_mobile: x, boton_y_mobile: y }))}
                onReset={() => setF(p => ({ ...p, boton_x_mobile: 8, boton_y_mobile: 85 }))}
              />
              <p className="text-xs text-slate-400 text-right">x={f.boton_x_mobile}% y={f.boton_y_mobile}%</p>
            </div>
          )}
        </div>
      )}

      {/* Fechas */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-700">Fecha inicio</label>
          <input type="datetime-local" value={f.fecha_inicio} onChange={e => set('fecha_inicio', e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none focus:border-brand-500" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700">Fecha fin</label>
          <input type="datetime-local" value={f.fecha_fin} onChange={e => set('fecha_fin', e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none focus:border-brand-500" />
        </div>
      </div>
      <p className="text-xs text-slate-400">Si las dejas vacías, el banner se muestra siempre.</p>

      {/* Activo */}
      <label className="flex items-center gap-2 cursor-pointer select-none">
        <div className="relative">
          <input type="checkbox" className="sr-only" checked={f.activo} onChange={e => set('activo', e.target.checked)} />
          <div className={`h-5 w-9 rounded-full transition-colors ${f.activo ? 'bg-brand-600' : 'bg-slate-300'}`} />
          <div className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${f.activo ? 'translate-x-4' : 'translate-x-0.5'}`} />
        </div>
        <span className="text-sm text-slate-700">Activo</span>
      </label>

      {/* Acciones */}
      <div className="flex gap-3 pt-2">
        <button type="submit" disabled={saving}
          className="flex-1 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50">
          {saving ? 'Guardando…' : 'Guardar banner'}
        </button>
        <button type="button" onClick={onCancel}
          className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">
          Cancelar
        </button>
      </div>
    </form>
  )
}

// ─── Página principal ─────────────────────────────────────────────────────────

export default function Banners() {
  const [banners, setBanners] = useState([])
  const [loading, setLoading] = useState(true)
  const [error,   setError]   = useState('')
  const [toast,   setToast]   = useState(null)
  const toastKey = useRef(0)

  const [vista, setVista] = useState('list')
  const [saving, setSaving] = useState(false)

  const showToast = useCallback((msg) => {
    toastKey.current++
    setToast({ msg, key: toastKey.current })
  }, [])

  async function loadBanners() {
    setLoading(true); setError('')
    const { data, error } = await supabase
      .from('banners')
      .select('*')
      .order('orden', { ascending: true })
    if (error) setError('No se pudieron cargar los banners.')
    else setBanners(data || [])
    setLoading(false)
  }

  useEffect(() => { loadBanners() }, [])

  function countActivos(lista = banners) {
    return lista.filter(b => estadoBanner(b) === 'activo').length
  }

  async function toggleActivo(banner) {
    const activosActuales = countActivos()
    if (banner.activo && activosActuales <= 1) {
      showToast('⚠️ Debe haber al menos un banner activo; si no, la tienda mostrará los banners de respaldo antiguos.')
      return
    }
    const nuevo = !banner.activo
    const { error } = await supabase.from('banners').update({ activo: nuevo }).eq('id', banner.id)
    if (error) { showToast('❌ No se pudo actualizar.'); return }
    setBanners(prev => prev.map(b => b.id === banner.id ? { ...b, activo: nuevo } : b))
    showToast(nuevo ? '✓ Banner activado' : '✓ Banner desactivado')
  }

  async function moverOrden(idx, dir) {
    const lista = [...banners]
    const target = idx + dir
    if (target < 0 || target >= lista.length) return
    ;[lista[idx], lista[target]] = [lista[target], lista[idx]]
    const updates = lista.map((b, i) => supabase.from('banners').update({ orden: i + 1 }).eq('id', b.id))
    const results = await Promise.all(updates)
    const err = results.find(r => r.error)
    if (err) { showToast('❌ No se pudo cambiar el orden.'); return }
    setBanners(lista.map((b, i) => ({ ...b, orden: i + 1 })))
  }

  async function borrar(banner) {
    const activosActuales = countActivos()
    if (estadoBanner(banner) === 'activo' && activosActuales <= 1) {
      showToast('⚠️ Debe haber al menos un banner activo; si no, la tienda mostrará los banners de respaldo antiguos.')
      return
    }
    if (!window.confirm(`¿Eliminar el banner "${banner.nombre}"? Esta acción no se puede deshacer.`)) return
    const { error } = await supabase.from('banners').delete().eq('id', banner.id)
    if (error) { showToast('❌ No se pudo eliminar.'); return }
    const nueva = banners.filter(b => b.id !== banner.id)
    if (nueva.length) {
      await Promise.all(nueva.map((b, i) => supabase.from('banners').update({ orden: i + 1 }).eq('id', b.id)))
    }
    setBanners(nueva.map((b, i) => ({ ...b, orden: i + 1 })))
    showToast('✓ Banner eliminado')
  }

  async function subirImagen(file) {
    const e = ext(file)
    const path = unique(e)
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false })
    if (error) throw new Error('Error al subir imagen: ' + error.message)
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path)
    return data.publicUrl
  }

  async function guardar(vals) {
    setSaving(true)
    try {
      let desktopUrl = vals.imagen_desktop_url
      let mobileUrl  = vals.imagen_mobile_url

      if (vals._desktop?.file) desktopUrl = await subirImagen(vals._desktop.file)
      if (vals._mobile?.file)  mobileUrl  = await subirImagen(vals._mobile.file)

      const isEditar = typeof vista === 'object'

      if (isEditar && !vals.activo) {
        const eraActivo = estadoBanner(vista) === 'activo'
        if (eraActivo && countActivos() <= 1) {
          showToast('⚠️ Debe haber al menos un banner activo; si no, la tienda mostrará los banners de respaldo antiguos.')
          setSaving(false); return
        }
      }

      const payload = {
        nombre:             vals.nombre,
        texto_alternativo:  vals.texto_alternativo,
        enlace:             vals.enlace,
        texto_boton:        vals.texto_boton,
        fecha_inicio:       vals.fecha_inicio || null,
        fecha_fin:          vals.fecha_fin    || null,
        activo:             vals.activo,
        imagen_desktop_url: desktopUrl,
        imagen_mobile_url:  mobileUrl,
        boton_x_desktop:    vals.boton_x_desktop,
        boton_y_desktop:    vals.boton_y_desktop,
        boton_x_mobile:     vals.boton_x_mobile,
        boton_y_mobile:     vals.boton_y_mobile,
        boton_tamano:       vals.boton_tamano,
        boton_color_fondo:  vals.boton_color_fondo,
        boton_color_texto:  vals.boton_color_texto,
      }

      if (isEditar) {
        const { error } = await supabase.from('banners').update(payload).eq('id', vista.id)
        if (error) throw error
      } else {
        const maxOrden = banners.length ? Math.max(...banners.map(b => b.orden)) : 0
        const { error } = await supabase.from('banners').insert({ ...payload, orden: maxOrden + 1 })
        if (error) throw error
      }

      showToast(isEditar ? '✓ Banner actualizado' : '✓ Banner creado')
      setVista('list')
      loadBanners()
    } catch (e) {
      showToast('❌ ' + e.message)
    } finally {
      setSaving(false)
    }
  }

  // ── render: formulario ──
  if (vista === 'crear' || typeof vista === 'object') {
    const isEditar = typeof vista === 'object'
    return (
      <div className="mx-auto max-w-2xl px-4 py-6">
        <PageHeader
          title={isEditar ? `Editar: ${vista.nombre}` : 'Nuevo banner'}
          action={
            <button onClick={() => setVista('list')}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50">
              ← Volver
            </button>
          }
        />
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <BannerForm
            initial={isEditar ? vista : null}
            onSave={guardar}
            onCancel={() => setVista('list')}
            saving={saving}
          />
        </div>
        {toast && <Toast key={toast.key} msg={toast.msg} onDone={() => setToast(null)} />}
      </div>
    )
  }

  // ── render: lista ──
  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <PageHeader
        title="Banners"
        description="Gestiona los banners del carrusel del home."
        action={
          <button onClick={() => setVista('crear')}
            className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
            + Nuevo banner
          </button>
        }
      />

      {loading && <p className="text-sm text-slate-500">Cargando banners…</p>}
      {error   && <p className="text-sm text-red-600">{error}</p>}

      {!loading && !error && banners.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-400">
          No hay banners. Crea el primero.
        </div>
      )}

      <div className="space-y-3">
        {banners.map((b, idx) => (
          <div key={b.id} className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="h-20 w-28 shrink-0 overflow-hidden rounded-lg border border-slate-100 bg-slate-50">
              {b.imagen_desktop_url
                ? <img src={b.imagen_desktop_url} alt={b.texto_alternativo || b.nombre} className="h-full w-full object-cover" />
                : <div className="flex h-full items-center justify-center text-slate-300 text-xs">Sin imagen</div>
              }
            </div>

            <div className="flex flex-1 flex-col justify-between min-w-0">
              <div className="flex flex-wrap items-start gap-2">
                <span className="truncate text-sm font-medium text-slate-900">{b.nombre}</span>
                <BadgeEstado banner={b} />
              </div>
              {b.enlace && <p className="mt-0.5 truncate text-xs text-slate-400">{b.enlace}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => toggleActivo(b)}
                  title={b.activo ? 'Desactivar' : 'Activar'}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50">
                  <span className={`inline-block h-3 w-5 rounded-full transition-colors ${b.activo ? 'bg-green-500' : 'bg-slate-300'}`} />
                  {b.activo ? 'Activo' : 'Inactivo'}
                </button>
                <button type="button" onClick={() => moverOrden(idx, -1)} disabled={idx === 0}
                  className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-500 hover:bg-slate-50 disabled:opacity-30" title="Subir">↑</button>
                <button type="button" onClick={() => moverOrden(idx, 1)} disabled={idx === banners.length - 1}
                  className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-500 hover:bg-slate-50 disabled:opacity-30" title="Bajar">↓</button>
                <button type="button" onClick={() => setVista(b)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50">
                  ✏️ Editar
                </button>
                <button type="button" onClick={() => borrar(b)}
                  className="rounded-lg border border-red-100 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50">
                  🗑 Borrar
                </button>
              </div>
            </div>

            <div className="shrink-0 self-start rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-mono text-slate-500">
              #{b.orden}
            </div>
          </div>
        ))}
      </div>

      {toast && <Toast key={toast.key} msg={toast.msg} onDone={() => setToast(null)} />}
    </div>
  )
}
