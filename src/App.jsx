import { Navigate, Route, BrowserRouter, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Categorias from './pages/Categorias'
import Productos from './pages/Productos'
import Pedidos from './pages/Pedidos'
import Resenas from './pages/Resenas'
import Usuarios from './pages/Usuarios'
import Stock from './pages/Stock'
import Historial from './pages/Historial'
import ConfiguracionEnvios from './pages/ConfiguracionEnvios'
import ConfiguracionTienda from './pages/ConfiguracionTienda'
import Banners from './pages/Banners'

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />

          <Route element={<ProtectedRoute />}>
            <Route element={<Layout />}>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/categorias" element={<Categorias />} />
              <Route path="/productos" element={<Productos />} />
              <Route path="/pedidos" element={<Pedidos />} />
              <Route path="/resenas" element={<Resenas />} />
              <Route path="/usuarios" element={<Usuarios />} />
              <Route path="/stock" element={<Stock />} />
              <Route path="/historial" element={<Historial />} />
              <Route path="/envios" element={<ConfiguracionEnvios />} />
              <Route path="/configuracion-tienda" element={<ConfiguracionTienda />} />
              <Route path="/banners" element={<Banners />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
