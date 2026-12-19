import { useEffect, useMemo, useState } from 'react'
import PageHeader from '../components/PageHeader'
import Modal from '../components/Modal'
import { supabase } from '../lib/supabase'

const ESTADOS_PEDIDO = [
  { value: 'confirmado', label: 'Confirmado', clase: 'bg-blue-50 text-blue-700' },
  { value: 'preparando', label: 'Preparando', clase: 'bg-amber-50 text-amber-700' },
  { value: 'enviado', label: 'Enviado', clase: 'bg-indigo-50 text-indigo-700' },
  { value: 'en_camino', label: 'En camino', clase: 'bg-purple-50 text-purple-700' },
  { value: 'entregado', label: 'Entregado', clase: 'bg-green-50 text-green-700' },
  { value: 'cancelado', label: 'Cancelado', clase: 'bg-red-50 text-red-700' },
  { value: 'devuelto', label: 'Rechazado / devuelto', clase: 'bg-rose-100 text-rose-800' },
]

const ACCIONES = {
  cancelar: { titulo: 'Cancelar pedido', confirmar: 'Sí, cancelar pedido' },
  rechazar: { titulo: 'Marcar como rechazado', confirmar: 'Sí, marcar rechazado' },
  recibido: { titulo: 'Paquete recibido de vuelta', confirmar: 'Sí, reingresar al stock' },
}

const puedeCancelar = (p) =>
  ['confirmado', 'preparando'].includes(p.estado_pedido) && !p.numero_guia && !p.heka_guide_number
const puedeRechazar = (p) => ['enviado', 'en_camino'].includes(p.estado_pedido)
const puedeRecibir = (p) => p.estado_pedido === 'devuelto' && !p.stock_devuelto_en
const debeReembolsar = (p) => p.estado_pedido === 'cancelado' && ['aprobado', 'pagado'].includes(p.estado_pago)

function textoUnidades(n) {
  return `${n} ${n === 1 ? 'unidad' : 'unidades'}`
}

function Alertas({ pedido }) {
  return (
    <>
      {pedido.aviso_pendiente && (
        <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white" title="El aviso de WhatsApp no salió: revisa el pedido">
          Aviso pendiente
        </span>
      )}
      {debeReembolsar(pedido) && (
        <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
          Pagado pero cancelado: reembolsar
        </span>
      )}
    </>
  )
}

const METODOS_ENVIO = {
  nacional: 'Envío nacional (Coordinadora)',
  recogida_local: 'Recogida en tienda',
}

const ESTADOS_PAGO = {
  pendiente: 'bg-amber-50 text-amber-700',
  aprobado: 'bg-green-50 text-green-700',
  rechazado: 'bg-red-50 text-red-700',
}

function badgeEstadoPedido(estado) {
  const info = ESTADOS_PEDIDO.find((e) => e.value === estado)
  return {
    label: info?.label || estado,
    clase: info?.clase || 'bg-slate-100 text-slate-600',
  }
}

function badgeEstadoPago(estado) {
  return ESTADOS_PAGO[estado] || 'bg-slate-100 text-slate-600'
}

function formatPrecio(valor) {
  if (valor === null || valor === undefined) return '—'
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(
    valor
  )
}

function formatFecha(iso) {
  return new Date(iso).toLocaleString('es-CO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const TRANSPORTADORAS_FALLBACK = [
  { distributor_id: 'coordinadora', nombre: 'Coordinadora' },
  { distributor_id: 'servientrega',  nombre: 'Servientrega' },
  { distributor_id: 'interrapidisimo', nombre: 'Interrapidísimo' },
  { distributor_id: 'envia',         nombre: 'Envía' },
  { distributor_id: 'tcc',           nombre: 'TCC' },
]

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL

async function callHeka(action, extra = {}) {
  const { data, error } = await supabase.functions.invoke('heka-guia', {
    body: { action, ...extra },
  })
  if (error) throw new Error(error.message)
  if (data?.error) throw new Error(data.error)
  return data
}

export default function Pedidos() {
  const [pedidos, setPedidos] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filtroEstado, setFiltroEstado] = useState('')

  const [detalle, setDetalle] = useState({ open: false, pedido: null })
  const [items, setItems] = useState([])
  const [cargandoItems, setCargandoItems] = useState(false)
  const [errorItems, setErrorItems] = useState('')

  // Modal generar guía Heka
  const [modalGuia, setModalGuia] = useState({ open: false, pedido: null })
  const [bodegas, setBodegas] = useState([])
  const [transportadoras, setTransportadoras] = useState([])
  const [warehouseId, setWarehouseId] = useState('')
  const [distributorId, setDistributorId] = useState('')
  const [cargandoGuia, setCargandoGuia] = useState(false)
  const [guiaGenerada, setGuiaGenerada] = useState('')
  const [errorGuia, setErrorGuia] = useState('')
  const [cargandoPdf, setCargandoPdf] = useState(null)

  // Guía manual Coordinadora
  const [inputGuiaCoord, setInputGuiaCoord] = useState('')
  const [errorGuiaCoord, setErrorGuiaCoord] = useState('')
  const [guardandoGuiaCoord, setGuardandoGuiaCoord] = useState(false)
  const [editandoGuiaCoord, setEditandoGuiaCoord] = useState(false)

  // Cancelar / rechazar / recibir de vuelta
  const [accion, setAccion] = useState(null)
  const [rechazos, setRechazos] = useState(0)

  useEffect(() => {
    loadPedidos()
  }, [])

  async function loadPedidos() {
    setLoading(true)
    setError('')
    try {
      const { data, error: pedidosError } = await supabase
        .from('pedidos')
        .select('*')
        .order('creado_en', { ascending: false })
      if (pedidosError) throw pedidosError
      setPedidos(data || [])
    } catch (err) {
      setError('No se pudieron cargar los pedidos. ' + err.message)
    } finally {
      setLoading(false)
    }
  }

  const pedidosFiltrados = useMemo(() => {
    if (!filtroEstado) return pedidos
    return pedidos.filter((p) => p.estado_pedido === filtroEstado)
  }, [pedidos, filtroEstado])

  async function abrirDetalle(pedido) {
    setDetalle({ open: true, pedido })
    setItems([])
    setErrorItems('')
    setCargandoItems(true)
    setRechazos(0)
    supabase.rpc('rechazos_cliente', { p_pedido_id: pedido.id }).then(({ data }) => setRechazos(data ?? 0))
    try {
      const { data, error: itemsError } = await supabase
        .from('pedido_items')
        .select('*')
        .eq('pedido_id', pedido.id)
      if (itemsError) throw itemsError
      setItems(data || [])
    } catch (err) {
      setErrorItems('No se pudieron cargar los productos del pedido. ' + err.message)
    } finally {
      setCargandoItems(false)
    }
  }

  function cerrarDetalle() {
    setDetalle({ open: false, pedido: null })
    setItems([])
    setInputGuiaCoord('')
    setErrorGuiaCoord('')
    setEditandoGuiaCoord(false)
  }

  async function abrirModalGuia(pedido) {
    setModalGuia({ open: true, pedido })
    setBodegas([])
    setTransportadoras([])
    setWarehouseId('')
    setDistributorId(pedido.transportadora_elegida || '')
    setGuiaGenerada('')
    setErrorGuia('')
    setCargandoGuia(true)
    try {
      const [bodegasData, transData] = await Promise.all([
        callHeka('listar_bodegas'),
        callHeka('listar_transportadoras', { pedido_id: pedido.id }),
      ])
      setBodegas(bodegasData.bodegas ?? [])
      const lista = transData.transportadoras?.length
        ? transData.transportadoras
        : TRANSPORTADORAS_FALLBACK
      setTransportadoras(lista)
      if (!distributorId && lista.length > 0) setDistributorId(lista[0].distributor_id)
    } catch (err) {
      setErrorGuia('No se pudieron cargar bodegas/transportadoras: ' + err.message)
    } finally {
      setCargandoGuia(false)
    }
  }

  function cerrarModalGuia() {
    setModalGuia({ open: false, pedido: null })
  }

  async function descargarPdf(pedido) {
    setCargandoPdf(pedido.id)
    try {
      const { data, error } = await supabase.functions.invoke('heka-guia', {
        body: { action: 'descargar_pdf', shipment_id: pedido.heka_shipment_id },
      })
      if (error) throw new Error(error.message)
      if (data?.error) throw new Error(data.error)

      if (data.tipo === 'pdf_base64') {
        const bytes = Uint8Array.from(atob(data.contenido), (c) => c.charCodeAt(0))
        const blob = new Blob([bytes], { type: 'application/pdf' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `guia-${pedido.heka_guide_number}.pdf`
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 10_000)
      } else if (data.tipo === 'url') {
        window.open(data.contenido, '_blank')
      } else {
        throw new Error('Formato de respuesta no reconocido: ' + JSON.stringify(data.contenido))
      }
    } catch (err) {
      setError('No se pudo descargar el PDF: ' + err.message)
    } finally {
      setCargandoPdf(null)
    }
  }

  async function generarGuia() {
    if (!warehouseId || !distributorId) {
      setErrorGuia('Selecciona bodega y transportadora.')
      return
    }
    setErrorGuia('')
    setCargandoGuia(true)
    try {
      const data = await callHeka('crear_guia', {
        pedido_id: modalGuia.pedido.id,
        distributor_id: distributorId,
        warehouse_id: warehouseId,
        es_contraentrega: modalGuia.pedido.metodo_pago === 'contraentrega',
      })
      setGuiaGenerada(String(data.guide_number))
      // Reflejar en la lista local
      setPedidos((prev) =>
        prev.map((p) =>
          p.id === modalGuia.pedido.id
            ? { ...p, numero_guia: String(data.guide_number), heka_guide_number: String(data.guide_number), estado_pedido: 'enviado' }
            : p
        )
      )
      if (detalle.pedido?.id === modalGuia.pedido.id) {
        setDetalle((d) => ({
          ...d,
          pedido: { ...d.pedido, numero_guia: String(data.guide_number), estado_pedido: 'enviado' },
        }))
      }
    } catch (err) {
      setErrorGuia(err.message)
    } finally {
      setCargandoGuia(false)
    }
  }

  async function pedirAccion(tipo) {
    const pedido = detalle.pedido
    setAccion({ tipo, pedido, cargando: true, resultado: null, error: '' })
    const { data, error: rpcError } = await supabase.rpc('gestionar_devolucion', {
      p_pedido_id: pedido.id, p_accion: tipo, p_simular: true,
    })
    setAccion((a) => a && { ...a, cargando: false, resultado: data, error: rpcError?.message ?? '' })
  }

  async function confirmarAccion() {
    const { tipo, pedido } = accion
    setAccion((a) => ({ ...a, cargando: true, error: '' }))
    try {
      const { error: rpcError } = await supabase.rpc('gestionar_devolucion', {
        p_pedido_id: pedido.id, p_accion: tipo, p_simular: false,
      })
      if (rpcError) throw rpcError
      const { data: actualizado, error: leerError } = await supabase
        .from('pedidos').select('*').eq('id', pedido.id).single()
      if (leerError) throw leerError
      setPedidos((prev) => prev.map((p) => (p.id === actualizado.id ? actualizado : p)))
      setDetalle((d) => (d.pedido?.id === actualizado.id ? { ...d, pedido: actualizado } : d))
      setAccion(null)
    } catch (err) {
      setAccion((a) => ({ ...a, cargando: false, error: err.message }))
    }
  }

  function copiarAlPortapapeles(texto) {
    navigator.clipboard.writeText(String(texto ?? '')).catch(() => {})
  }

  function validarNumeroGuia(valor) {
    const v = valor.trim()
    if (!v) return 'El número de guía no puede estar vacío.'
    if (!/^\d+$/.test(v)) return 'Solo se permiten dígitos (sin espacios ni letras).'
    return ''
  }

  function urlWhatsAppCoord() {
    const tel = String(detalle.pedido.cliente_telefono ?? '').replace(/[\s\-().+]/g, '')
    if (!tel || !/^\d{7,15}$/.test(tel)) return null
    const intl = tel.startsWith('57') ? tel : `57${tel}`
    const nombre = detalle.pedido.cliente_nombre ?? 'cliente'
    const pedido = detalle.pedido.numero_pedido ?? ''
    const guia = detalle.pedido.numero_guia ?? ''
    const msg = `Hola ${nombre}, tu pedido ${pedido} de MatCell ya fue enviado por Coordinadora. Tu número de guía es ${guia}. Puedes hacer seguimiento en el sitio de Coordinadora con ese número. ¡Gracias por tu compra!`
    return `https://wa.me/${intl}?text=${encodeURIComponent(msg)}`
  }

  async function guardarGuiaCoordinadora() {
    const numeroLimpio = inputGuiaCoord.trim()
    const err = validarNumeroGuia(numeroLimpio)
    if (err) { setErrorGuiaCoord(err); return }

    const confirmado = window.confirm(
      `¿Guardar el número de guía "${numeroLimpio}"?\n\nEsto marcará el pedido como enviado.`
    )
    if (!confirmado) return

    setGuardandoGuiaCoord(true)
    setErrorGuiaCoord('')
    try {
      const { error: updateError } = await supabase
        .from('pedidos')
        .update({ numero_guia: numeroLimpio, estado_pedido: 'enviado' })
        .eq('id', detalle.pedido.id)
      if (updateError) throw updateError

      setPedidos((prev) =>
        prev.map((p) =>
          p.id === detalle.pedido.id
            ? { ...p, numero_guia: numeroLimpio, estado_pedido: 'enviado' }
            : p
        )
      )
      setDetalle((d) => ({
        ...d,
        pedido: { ...d.pedido, numero_guia: numeroLimpio, estado_pedido: 'enviado' },
      }))
      setInputGuiaCoord('')
      setEditandoGuiaCoord(false)
    } catch (err) {
      setErrorGuiaCoord('No se pudo guardar la guía. ' + err.message)
    } finally {
      setGuardandoGuiaCoord(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Pedidos"
        description="Consulta pedidos, su estado y número de guía (sincronizado vía Coordinadora)."
      />

      <div className="mb-4 flex items-center gap-3">
        <label className="text-sm font-medium text-slate-700">Filtrar por estado:</label>
        <select
          value={filtroEstado}
          onChange={(e) => setFiltroEstado(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        >
          <option value="">Todos</option>
          {ESTADOS_PEDIDO.map((e) => (
            <option key={e.value} value={e.value}>
              {e.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Cargando pedidos…
        </div>
      ) : pedidosFiltrados.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No hay pedidos para mostrar.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">N° pedido</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Ciudad</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Estado pedido</th>
                <th className="px-4 py-3">Estado pago</th>
                <th className="px-4 py-3">Fecha</th>
              </tr>
            </thead>
            <tbody>
              {pedidosFiltrados.map((pedido) => {
                const estadoPedido = badgeEstadoPedido(pedido.estado_pedido)
                return (
                  <tr
                    key={pedido.id}
                    onClick={() => abrirDetalle(pedido)}
                    className="cursor-pointer border-t border-slate-100 transition-colors hover:bg-slate-50"
                  >
                    <td className="px-4 py-3 font-medium text-slate-900">{pedido.numero_pedido}</td>
                    <td className="px-4 py-3 text-slate-700">{pedido.cliente_nombre}</td>
                    <td className="px-4 py-3 text-slate-500">{pedido.ciudad || '—'}</td>
                    <td className="px-4 py-3 text-slate-700">{formatPrecio(pedido.total)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${estadoPedido.clase}`}>
                          {estadoPedido.label}
                        </span>
                        {pedido.metodo_pago === 'contraentrega' && (
                          <span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white" style={{ backgroundColor: '#FF6B00' }}>
                            Contraentrega
                          </span>
                        )}
                        {pedido.proveedor_cotizacion === 'coordinadora' && (
                          <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-700">
                            COOR
                          </span>
                        )}
                        {pedido.proveedor_cotizacion === 'heka' && (
                          <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-700">
                            HEKA
                          </span>
                        )}
                        <Alertas pedido={pedido} />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${badgeEstadoPago(
                          pedido.estado_pago
                        )}`}
                      >
                        {pedido.estado_pago}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatFecha(pedido.creado_en)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={detalle.open}
        title={detalle.pedido ? `Pedido ${detalle.pedido.numero_pedido}` : 'Pedido'}
        onClose={cerrarDetalle}
        maxWidth="max-w-2xl"
      >
        {detalle.pedido && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              {(() => {
                const estadoPedido = badgeEstadoPedido(detalle.pedido.estado_pedido)
                return (
                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${estadoPedido.clase}`}>
                    {estadoPedido.label}
                  </span>
                )
              })()}
              {detalle.pedido.metodo_pago === 'contraentrega' && (
                <span className="rounded-full px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-white" style={{ backgroundColor: '#FF6B00' }}>
                  Contraentrega
                </span>
              )}
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-medium ${badgeEstadoPago(
                  detalle.pedido.estado_pago
                )}`}
              >
                Pago: {detalle.pedido.estado_pago}
              </span>
              <Alertas pedido={detalle.pedido} />
              <span className="text-xs text-slate-500">{formatFecha(detalle.pedido.creado_en)}</span>
            </div>

            {rechazos > 0 && (
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
                Este cliente tiene {rechazos} {rechazos === 1 ? 'pedido contra entrega rechazado' : 'pedidos contra entrega rechazados'} (por teléfono o correo).
              </p>
            )}

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Datos del cliente
              </h3>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-slate-500">Nombre</dt>
                  <dd className="font-medium text-slate-900">{detalle.pedido.cliente_nombre}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Teléfono</dt>
                  <dd className="font-medium text-slate-900">{detalle.pedido.cliente_telefono}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Email</dt>
                  <dd className="font-medium text-slate-900">{detalle.pedido.cliente_email || '—'}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Dirección</dt>
                  <dd className="font-medium text-slate-900">{detalle.pedido.direccion || '—'}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Departamento</dt>
                  <dd className="font-medium text-slate-900">{detalle.pedido.departamento || '—'}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Ciudad</dt>
                  <dd className="font-medium text-slate-900">{detalle.pedido.ciudad || '—'}</dd>
                </div>
              </dl>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Envío</h3>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-slate-500">Método de envío</dt>
                  <dd className="font-medium text-slate-900">
                    {METODOS_ENVIO[detalle.pedido.metodo_envio] || detalle.pedido.metodo_envio}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Número de guía</dt>
                  <dd className="font-medium text-slate-900">{detalle.pedido.numero_guia || 'Aún sin asignar'}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Costo de envío</dt>
                  <dd className="font-medium text-slate-900">{formatPrecio(detalle.pedido.costo_envio)}</dd>
                </div>
              </dl>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Productos</h3>
              {errorItems && (
                <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{errorItems}</p>
              )}
              {cargandoItems ? (
                <p className="text-sm text-slate-500">Cargando productos…</p>
              ) : items.length === 0 ? (
                <p className="text-sm text-slate-500">Este pedido no tiene productos registrados.</p>
              ) : (
                <div className="overflow-hidden rounded-lg border border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Producto</th>
                        <th className="px-3 py-2">Cantidad</th>
                        <th className="px-3 py-2">Precio unitario</th>
                        <th className="px-3 py-2">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => (
                        <tr key={item.id} className="border-t border-slate-100">
                          <td className="px-3 py-2 text-slate-900">{item.nombre_producto}</td>
                          <td className="px-3 py-2 text-slate-700">{item.cantidad}</td>
                          <td className="px-3 py-2 text-slate-700">{formatPrecio(item.precio_unitario)}</td>
                          <td className="px-3 py-2 text-slate-700">
                            {formatPrecio(item.cantidad * item.precio_unitario)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {detalle.pedido.metodo_pago === 'contraentrega' && detalle.pedido.tarifa_contraentrega && (
              <div className="flex items-center gap-2 rounded-lg border border-orange-100 bg-orange-50 px-3 py-2 text-sm">
                <span className="text-orange-600">Tarifa contraentrega:</span>
                <span className="font-semibold text-orange-800">{formatPrecio(detalle.pedido.tarifa_contraentrega)}</span>
              </div>
            )}

            <div className="border-t border-slate-200 pt-4 space-y-4">
              <div className="flex gap-6 text-sm">
                <div>
                  <span className="text-slate-500">Subtotal: </span>
                  <span className="font-medium text-slate-900">{formatPrecio(detalle.pedido.subtotal)}</span>
                </div>
                <div>
                  <span className="text-slate-500">Envío: </span>
                  <span className="font-medium text-slate-900">{formatPrecio(detalle.pedido.costo_envio)}</span>
                </div>
                <div>
                  <span className="text-slate-500">Total: </span>
                  <span className="font-semibold text-slate-900">{formatPrecio(detalle.pedido.total)}</span>
                </div>
              </div>

              {detalle.pedido.metodo_envio !== 'recogida_local' && !['cancelado', 'devuelto'].includes(detalle.pedido.estado_pedido) && (() => {
                const esCoord = detalle.pedido.proveedor_cotizacion === 'coordinadora'
                const tieneGuia = !!detalle.pedido.numero_guia
                const tieneGuiaHeka = !!detalle.pedido.heka_guide_number

                // ── COORDINADORA ──────────────────────────────────────────
                if (esCoord) {
                  const esContraentrega = detalle.pedido.metodo_pago === 'contraentrega'
                  const contenido = items.map((i) => `${i.nombre_producto} x${i.cantidad}`).join(' · ') || '—'

                  if (tieneGuia && !editandoGuiaCoord) {
                    const waUrl = urlWhatsAppCoord()
                    const telRaw = String(detalle.pedido.cliente_telefono ?? '').replace(/[\s\-().+]/g, '')
                    const telValido = telRaw && /^\d{7,15}$/.test(telRaw)
                    return (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-medium text-green-700">
                          Guía Coordinadora: {detalle.pedido.numero_guia}
                        </span>
                        <button
                          type="button"
                          onClick={() => { setInputGuiaCoord(detalle.pedido.numero_guia); setEditandoGuiaCoord(true); setErrorGuiaCoord('') }}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          ✏️ Editar número
                        </button>
                        {telValido ? (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1.5 rounded-lg bg-green-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-600"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5">
                              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/>
                              <path d="M12 0C5.373 0 0 5.373 0 12c0 2.127.558 4.126 1.533 5.857L.057 23.882a.5.5 0 0 0 .615.613l6.154-1.605A11.945 11.945 0 0 0 12 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.9a9.882 9.882 0 0 1-5.031-1.374l-.361-.214-3.741.976.999-3.648-.235-.374A9.86 9.86 0 0 1 2.1 12C2.1 6.533 6.533 2.1 12 2.1c5.467 0 9.9 4.433 9.9 9.9 0 5.467-4.433 9.9-9.9 9.9z"/>
                            </svg>
                            Avisar por WhatsApp
                          </a>
                        ) : (
                          <span className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-400 cursor-not-allowed" title="Teléfono del cliente no disponible o inválido">
                            WhatsApp no disponible
                          </span>
                        )}
                      </div>
                    )
                  }

                  return (
                    <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 space-y-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                        📋 Datos para crear la guía en Coordinadora
                      </p>

                      {[
                        { label: 'Destinatario', valor: detalle.pedido.cliente_nombre },
                        { label: 'Teléfono', valor: detalle.pedido.cliente_telefono },
                        { label: 'Dirección', valor: detalle.pedido.direccion },
                        { label: 'Ciudad', valor: [detalle.pedido.ciudad, detalle.pedido.departamento].filter(Boolean).join(', ') },
                        { label: 'Contenido', valor: contenido },
                        { label: 'Valor declarado', valor: formatPrecio(detalle.pedido.subtotal) },
                        ...(esContraentrega ? [{
                          label: 'Contraentrega — recaudar',
                          valor: formatPrecio(detalle.pedido.total),
                          destacado: true,
                        }] : []),
                      ].map(({ label, valor, destacado }) => (
                        <div key={label} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm shadow-sm">
                          <span className="text-slate-500 shrink-0">{label}</span>
                          <span className={`font-medium truncate ${destacado ? 'text-orange-700' : 'text-slate-900'}`}>{valor || '—'}</span>
                          <button
                            type="button"
                            onClick={() => copiarAlPortapapeles(valor)}
                            title="Copiar"
                            className="shrink-0 rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100 active:bg-slate-200"
                          >
                            Copiar
                          </button>
                        </div>
                      ))}

                      <div className="pt-1 space-y-1">
                        <label className="block text-xs font-medium text-blue-700">
                          {editandoGuiaCoord ? 'Corregir número de guía' : 'Número de guía (pegar desde Coordinadora)'}
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="Ej. 9512345678"
                            value={inputGuiaCoord}
                            onChange={(e) => { setInputGuiaCoord(e.target.value); setErrorGuiaCoord('') }}
                            className={`flex-1 rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 ${errorGuiaCoord ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : 'border-slate-300 focus:border-blue-400 focus:ring-blue-100'}`}
                          />
                          <button
                            type="button"
                            disabled={guardandoGuiaCoord}
                            onClick={guardarGuiaCoordinadora}
                            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                          >
                            {guardandoGuiaCoord ? 'Guardando…' : 'Guardar guía'}
                          </button>
                          {editandoGuiaCoord && (
                            <button
                              type="button"
                              onClick={() => { setEditandoGuiaCoord(false); setInputGuiaCoord(''); setErrorGuiaCoord('') }}
                              className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
                            >
                              Cancelar
                            </button>
                          )}
                        </div>
                        {errorGuiaCoord && (
                          <p className="text-xs text-red-600">{errorGuiaCoord}</p>
                        )}
                      </div>
                    </div>
                  )
                }

                // ── HEKA (comportamiento sin cambios) ─────────────────────
                if (tieneGuiaHeka) {
                  return (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-medium text-green-700">
                        Guía: {detalle.pedido.heka_guide_number}
                      </span>
                      {detalle.pedido.heka_shipment_id && (
                        <button
                          type="button"
                          disabled={cargandoPdf === detalle.pedido.id}
                          onClick={() => descargarPdf(detalle.pedido)}
                          className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-default disabled:opacity-50"
                        >
                          {cargandoPdf === detalle.pedido.id ? 'Descargando…' : '📄 Descargar guía PDF'}
                        </button>
                      )}
                    </div>
                  )
                }

                return (
                  <button
                    type="button"
                    onClick={() => abrirModalGuia(detalle.pedido)}
                    className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
                  >
                    📦 Generar guía
                  </button>
                )
              })()}

              {(puedeCancelar(detalle.pedido) || puedeRechazar(detalle.pedido) || puedeRecibir(detalle.pedido)) && (
                <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                  {puedeCancelar(detalle.pedido) && (
                    <button type="button" onClick={() => pedirAccion('cancelar')}
                      className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50">
                      Cancelar pedido
                    </button>
                  )}
                  {puedeRechazar(detalle.pedido) && (
                    <button type="button" onClick={() => pedirAccion('rechazar')}
                      className="rounded-lg border border-rose-200 px-4 py-2 text-sm font-medium text-rose-800 hover:bg-rose-50">
                      Marcar rechazado / devuelto
                    </button>
                  )}
                  {puedeRecibir(detalle.pedido) && (
                    <button type="button" onClick={() => pedirAccion('recibido')}
                      className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
                      Paquete recibido de vuelta
                    </button>
                  )}
                </div>
              )}
              {detalle.pedido.stock_devuelto_en && (
                <p className="text-xs text-slate-500">Stock procesado el {formatFecha(detalle.pedido.stock_devuelto_en)}.</p>
              )}
            </div>
          </div>
        )}
      </Modal>

      {accion && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4">
          <div role="dialog" aria-modal="true" className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-base font-semibold text-slate-900">
              {ACCIONES[accion.tipo].titulo} — {accion.pedido.numero_pedido}
            </h2>
            {accion.cargando && <p className="text-sm text-slate-500">Procesando…</p>}
            {accion.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{accion.error}</p>}
            {accion.resultado && !accion.cargando && (
              <div className="space-y-2 text-sm text-slate-700">
                {accion.resultado.ya_hecho ? (
                  <p>Esta acción ya se había hecho. No se devuelve nada.</p>
                ) : accion.tipo === 'rechazar' ? (
                  <p>¿Seguro? El stock <strong>no</strong> se devuelve todavía (0 unidades). Se devuelve cuando marques “Paquete recibido de vuelta”.</p>
                ) : (
                  <p>¿Seguro? Esto devuelve <strong>{textoUnidades(accion.resultado.unidades)}</strong> al stock.</p>
                )}
                {accion.resultado.omitidas > 0 && (
                  <p className="text-amber-700">
                    {textoUnidades(accion.resultado.omitidas)} no se pueden reingresar porque la variante ya no existe.
                  </p>
                )}
                {accion.tipo === 'cancelar' && accion.pedido.metodo_pago !== 'contraentrega' && accion.pedido.estado_pago === 'pendiente' && (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
                    Este pedido de Wompi no está pagado. Hasta actualizar el webhook, si el pago se aprueba después se descontará stock que no podrás reingresar desde aquí.
                  </p>
                )}
                {accion.tipo === 'cancelar' && ['aprobado', 'pagado'].includes(accion.pedido.estado_pago) && (
                  <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700">Está pagado: tendrás que reembolsarlo a mano.</p>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAccion(null)} disabled={accion.cargando}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50">
                Volver
              </button>
              {accion.resultado && !accion.resultado.ya_hecho && (
                <button type="button" onClick={confirmarAccion} disabled={accion.cargando}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50">
                  {ACCIONES[accion.tipo].confirmar}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal generar guía Heka */}
      {modalGuia.open && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                Generar guía — {modalGuia.pedido?.numero_pedido}
              </h2>
              <button
                type="button"
                onClick={cerrarModalGuia}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className="space-y-4 px-6 py-5">
              {guiaGenerada ? (
                <div className="rounded-xl bg-green-50 p-4 text-center">
                  <p className="text-sm font-medium text-green-700">¡Guía generada exitosamente!</p>
                  <p className="mt-1 text-2xl font-bold text-green-800">{guiaGenerada}</p>
                  <p className="mt-1 text-xs text-green-600">El pedido fue marcado como Enviado.</p>
                </div>
              ) : (
                <>
                  {errorGuia && (
                    <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{errorGuia}</p>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Bodega de despacho</label>
                    {cargandoGuia && bodegas.length === 0 ? (
                      <p className="text-xs text-slate-400">Cargando bodegas…</p>
                    ) : (
                      <select
                        value={warehouseId}
                        onChange={(e) => setWarehouseId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                      >
                        <option value="">— Selecciona bodega —</option>
                        {bodegas.map((b) => (
                          <option key={b.id ?? b.warehouse_id ?? b.name} value={b.id ?? b.warehouse_id}>
                            {b.name ?? b.nombre ?? b.id}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Transportadora</label>
                    {cargandoGuia && transportadoras.length === 0 ? (
                      <p className="text-xs text-slate-400">Cargando transportadoras…</p>
                    ) : (
                      <select
                        value={distributorId}
                        onChange={(e) => setDistributorId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                      >
                        <option value="">— Selecciona transportadora —</option>
                        {transportadoras.map((t) => (
                          <option key={t.distributor_id} value={t.distributor_id}>
                            {t.nombre}
                            {t.precio ? ` — ${formatPrecio(t.precio)}` : ''}
                            {t.tiempo ? ` · ${t.tiempo}` : ''}
                          </option>
                        ))}
                      </select>
                    )}
                    {modalGuia.pedido?.transportadora_elegida && (
                      <p className="mt-1 text-xs text-slate-400">
                        El cliente eligió: {modalGuia.pedido.transportadora_elegida}
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 px-6 py-4">
              {guiaGenerada ? (
                <button
                  type="button"
                  onClick={cerrarModalGuia}
                  className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
                >
                  Cerrar
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={cerrarModalGuia}
                    className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={cargandoGuia || !warehouseId || !distributorId}
                    onClick={generarGuia}
                    className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:cursor-default disabled:opacity-50"
                  >
                    {cargandoGuia ? 'Procesando…' : 'Confirmar y generar'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
