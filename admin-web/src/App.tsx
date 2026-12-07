import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { Loading } from './components/ui';
import { useAuth } from './lib/auth';
import Broadcast from './pages/Broadcast';
import CashPage from './pages/Cash';
import Custody from './pages/Custody';
import CustomerDetail from './pages/CustomerDetail';
import Customers from './pages/Customers';
import Dashboard from './pages/Dashboard';
import InvoiceDetail from './pages/InvoiceDetail';
import Invoices from './pages/Invoices';
import Items from './pages/Items';
import LiveMap from './pages/LiveMap';
import Login from './pages/Login';
import MachineDetail from './pages/MachineDetail';
import MachineModels from './pages/MachineModels';
import NotFound from './pages/NotFound';
import Machines from './pages/Machines';
import Reports from './pages/Reports';
import Settings from './pages/Settings';
import TechnicianDetail from './pages/TechnicianDetail';
import Technicians from './pages/Technicians';
import TicketDetail from './pages/TicketDetail';
import Tickets from './pages/Tickets';
import Workshop from './pages/Workshop';
import WorkshopDetail from './pages/WorkshopDetail';

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Login />;
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/tickets" element={<Tickets />} />
        <Route path="/tickets/:id" element={<TicketDetail />} />
        <Route path="/workshop" element={<Workshop />} />
        <Route path="/workshop/:id" element={<WorkshopDetail />} />
        <Route path="/machines" element={<Machines />} />
        <Route path="/machines/:id" element={<MachineDetail />} />
        <Route path="/machine-models" element={<MachineModels />} />
        <Route path="/customers" element={<Customers />} />
        <Route path="/customers/:id" element={<CustomerDetail />} />
        <Route path="/technicians" element={<Technicians />} />
        <Route path="/technicians/:id" element={<TechnicianDetail />} />
        <Route path="/items" element={<Items />} />
        <Route path="/custody" element={<Custody />} />
        <Route path="/invoices" element={<Invoices />} />
        <Route path="/invoices/:id" element={<InvoiceDetail />} />
        <Route path="/cash" element={<CashPage />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/broadcast" element={<Broadcast />} />
        <Route path="/map" element={<LiveMap />} />
        <Route path="/settings" element={<Settings />} />
        {/* بعد الدخول من رابط /login نروح للرئيسية */}
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  );
}
