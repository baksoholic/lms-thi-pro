import { MotionConfig } from "motion/react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import AppShell from "@/components/layout/AppShell";
import { useMe } from "@/hooks/useMe";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import Courses from "@/pages/Courses";
import CourseRoom from "@/pages/CourseRoom";
import FinalExam from "@/pages/FinalExam";
import AccountSecurity from "@/pages/AccountSecurity";
import { Certificates, MyAssignments } from "@/pages/LearnerPages";
import AdminCourses from "@/pages/admin/AdminCourses";
import CourseBuilder from "@/pages/admin/CourseBuilder";
import ReviewQueue from "@/pages/admin/ReviewQueue";
import OfflineTrainings from "@/pages/admin/OfflineTrainings";
import Users from "@/pages/admin/Users";
import MasterUnits from "@/pages/admin/MasterUnits";
import UserLogs from "@/pages/admin/UserLogs";
import DatabaseBackup from "@/pages/admin/DatabaseBackup";
import Integrations from "@/pages/admin/Integrations";
import Settings from "@/pages/admin/Settings";
import VerifyCertificate from "@/pages/VerifyCertificate";

function CourseManagerOnly({ children }: { children: React.ReactNode }) {
  const me = useMe();
  return me.role === "fasilitator" || me.role === "admin" || me.role === "superadmin"
    ? <>{children}</>
    : <Navigate to="/dashboard" replace />;
}

function AdminOnly({ children }: { children: React.ReactNode }) {
  const me = useMe();
  return me.role === "admin" || me.role === "superadmin" ? <>{children}</> : <Navigate to="/dashboard" replace />;
}

function SuperAdminOnly({ children }: { children: React.ReactNode }) {
  const me = useMe();
  return me.role === "superadmin" ? <>{children}</> : <Navigate to="/dashboard" replace />;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/verify/:serial" element={<VerifyCertificate />} />
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/courses" element={<Courses />} />
          <Route path="/courses/:courseId" element={<CourseRoom />} />
          <Route path="/courses/:courseId/final" element={<FinalExam />} />
          <Route path="/assignments" element={<MyAssignments />} />
          <Route path="/certificates" element={<Certificates />} />
          <Route path="/account" element={<AccountSecurity />} />
          <Route path="/admin/courses" element={<CourseManagerOnly><AdminCourses /></CourseManagerOnly>} />
          <Route path="/admin/courses/:courseId" element={<CourseManagerOnly><CourseBuilder /></CourseManagerOnly>} />
          <Route path="/admin/review" element={<CourseManagerOnly><ReviewQueue /></CourseManagerOnly>} />
          <Route path="/admin/offline-trainings" element={<AdminOnly><OfflineTrainings /></AdminOnly>} />
          <Route path="/admin/settings" element={<AdminOnly><Settings /></AdminOnly>} />
          <Route path="/admin/users" element={<SuperAdminOnly><Users /></SuperAdminOnly>} />
          <Route path="/admin/units" element={<SuperAdminOnly><MasterUnits /></SuperAdminOnly>} />
          <Route path="/admin/logs" element={<SuperAdminOnly><UserLogs /></SuperAdminOnly>} />
          <Route path="/admin/database" element={<SuperAdminOnly><DatabaseBackup /></SuperAdminOnly>} />
          <Route path="/admin/integrations" element={<SuperAdminOnly><Integrations /></SuperAdminOnly>} />
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
      <Toaster richColors position="top-right" />
      </TooltipProvider>
    </MotionConfig>
  );
}
