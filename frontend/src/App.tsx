import { Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import AppShell from "@/components/layout/AppShell";
import { useMe } from "@/hooks/useMe";
import Login from "@/pages/Login";
import MockHrms from "@/pages/MockHrms";
import Dashboard from "@/pages/Dashboard";
import Courses from "@/pages/Courses";
import CourseRoom from "@/pages/CourseRoom";
import FinalExam from "@/pages/FinalExam";
import { Certificates, MyAssignments } from "@/pages/LearnerPages";
import AdminCourses from "@/pages/admin/AdminCourses";
import CourseBuilder from "@/pages/admin/CourseBuilder";
import ReviewQueue from "@/pages/admin/ReviewQueue";
import OfflineTrainings from "@/pages/admin/OfflineTrainings";
import Integrations from "@/pages/admin/Integrations";
import Settings from "@/pages/admin/Settings";
import VerifyCertificate from "@/pages/VerifyCertificate";

function SuperAdminOnly({ children }: { children: React.ReactNode }) {
  const me = useMe();
  return me.role === "superadmin" ? <>{children}</> : <Navigate to="/dashboard" replace />;
}

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/mock-hrms" element={<MockHrms />} />
        <Route path="/verify/:serial" element={<VerifyCertificate />} />
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/courses" element={<Courses />} />
          <Route path="/courses/:courseId" element={<CourseRoom />} />
          <Route path="/courses/:courseId/final" element={<FinalExam />} />
          <Route path="/assignments" element={<MyAssignments />} />
          <Route path="/certificates" element={<Certificates />} />
          <Route path="/admin/courses" element={<SuperAdminOnly><AdminCourses /></SuperAdminOnly>} />
          <Route path="/admin/courses/:courseId" element={<SuperAdminOnly><CourseBuilder /></SuperAdminOnly>} />
          <Route path="/admin/review" element={<SuperAdminOnly><ReviewQueue /></SuperAdminOnly>} />
          <Route path="/admin/offline-trainings" element={<SuperAdminOnly><OfflineTrainings /></SuperAdminOnly>} />
          <Route path="/admin/integrations" element={<SuperAdminOnly><Integrations /></SuperAdminOnly>} />
          <Route path="/admin/settings" element={<SuperAdminOnly><Settings /></SuperAdminOnly>} />
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
      <Toaster richColors position="top-right" />
    </>
  );
}
