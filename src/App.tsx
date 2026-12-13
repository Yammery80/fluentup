import { Navigate, Route, Routes } from "react-router-dom";
import PublicHome from "./features/public/PublicHome";
import StorePage from "./features/store/StorePage";
import ProductPage from "./features/store/ProductPage";
import OrderPage from "./features/store/OrderPage";
import LoginPage from "./features/auth/LoginPage";
import ProtectedRoute from "./features/auth/ProtectedRoute";
import AppLayout from "./components/AppLayout";
import Section from "./features/dashboard/Section";
import { useAuth } from "./features/auth/AuthContext";
import { homePath } from "./types/roles";

function AppIndex() { const { role } = useAuth(); return <Navigate to={role ? homePath(role) : "/login"} replace />; }

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<PublicHome />} />
      <Route path="/tienda" element={<StorePage />} />
      <Route path="/tienda/pedido/:orderId" element={<OrderPage />} />
      <Route path="/tienda/:slug" element={<ProductPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/app" element={<AppLayout />}>
          <Route index element={<AppIndex />} />
          <Route path=":section" element={<Section />} />
          <Route path=":section/:id" element={<Section />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
