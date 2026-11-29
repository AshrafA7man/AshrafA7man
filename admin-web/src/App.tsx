import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { Loading } from './components/ui';
import { useAuth } from './lib/auth';
import CashPage from './pages/Cash';
import CustomerDetail from './pages/CustomerDetail';
import Customers from './pages/Customers';
import Dashboard from './pages/Dashboard';
import InvoiceDetail from './pages/InvoiceDetail';
import Invoices from './pages/Invoices';
import Items from './pages/Items';
import Login from './pages/Login';
import MachineDetail from './pages/MachineDetail';
import Machines from './pages/Machines';
import RentalBilling from './pages/RentalBilling';
import TechnicianDetail from './pages/TechnicianDetail';
import Technicians from './pages/Technicians';
import TicketDetail from './pages/TicketDetail';
import Tickets from './pages/Tickets';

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
        <Route path="/machines" element={<Machines />} />
        <Route path="/machines/:id" element={<MachineDetail />} />
        <Route path="/customers" element={<Customers />} />
        <Route path="/customers/:id" element={<CustomerDetail />} />
        <Route path="/technicians" element={<Technicians />} />
        <Route path="/technicians/:id" element={<TechnicianDetail />} />
        <Route path="/items" element={<Items />} />
        <Route path="/invoices" element={<Invoices />} />
        <Route path="/invoices/:id" element={<InvoiceDetail />} />
        <Route path="/rental-billing" element={<RentalBilling />} />
        <Route path="/cash" element={<CashPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
