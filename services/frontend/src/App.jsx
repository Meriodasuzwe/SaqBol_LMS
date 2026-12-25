import Grants from './grants/Grants';
import ExamDraftPage from './question-bank/ExamDraftPage';
import QuestionBankPage from './question-bank/QuestionBankPage';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useState, useEffect } from 'react';
import api from './api';

import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import Footer from './Footer';

import { GoogleOAuthProvider } from '@react-oauth/google';

import StudentHome from './student/StudentHome';
import Welcome from './learning/Welcome';
import Login from './Login';
import Register from './Register';
import Landing from './Landing';
import ForgotPassword from './ForgotPassword';
import ResetPassword from './ResetPassword';
import VerifyEmail from './VerifyEmail';
import CourseList from './CourseList';
import Learning from './learning/Learning';
import CourseDetail from './CourseDetail';
import QuizPage from './QuizPage';
import ExamPage from './exams/ExamPage';
import Profile from './Profile';
import VerifyCertificate from './VerifyCertificate';
import LessonPage from './LessonPage';

import CourseBuilder from './CourseBuilder/CourseBuilder';
import Terms from './pages/legal/Terms';
import Privacy from './pages/legal/Privacy';
import Cookies from './pages/legal/Cookies';
import Settings from './pages/Settings';
import DataProcessing from './pages/legal/DataProcessing';
import Navbar from './Navbar';
import AdminPanel from './AdminPanel';
import AdminStats from './AdminStats';
import BugReportWidget from './BugReportWidget';
import About from './About';
import CorporatePage from './CorporatePage';
import CorporateDashboard from './CorporateDashboard';
import { examReturnState } from './utils/examReturn';

function AppLayout({ user, isLoggedIn, userRole, onLogout, isTeacher, onLoginSuccess }) {
  const location = useLocation();
  const isLanding = location.pathname === '/' && userRole !== 'student';
  const isLesson = location.pathname.startsWith('/lesson/');
  const isExam = location.pathname === '/exams' || location.pathname.startsWith('/exams/');
  const authState = examReturnState(location.state);
  const welcome = location.pathname === '/welcome';
  if (welcome) {
    if (!isLoggedIn) return <Navigate replace to="/login"/>;
    return userRole === 'student' ? <Welcome userId={user?.id}/> : <Navigate replace to="/courses"/>;
  }
  const afterLogin = authState?.grantGoal
    ? <Navigate replace to="/settings?tab=preparation" state={authState}/>
    : <Navigate replace to={authState?.examReturn ?? (userRole === 'student' ? '/welcome' : '/courses')} />;
  const examPage = isLoggedIn ? <ExamPage /> : (
    <Navigate replace to="/login" state={{ examReturn: location.pathname + location.search }} />
  );
  
  const isBuilder = /^\/teacher\/course\/[^/]+\/builder\/?$/.test(location.pathname);

  return (
    <div className="min-h-screen bg-base-100 font-sans text-base-content flex flex-col transition-colors duration-300">
      {!isLanding && <Navbar
        isLoggedIn={isLoggedIn}
        userRole={userRole}
        onLogout={onLogout}
      />}

      {isLanding ? (
        <div className="flex-grow">
          <Routes>
            <Route path="/" element={<Landing isLoggedIn={isLoggedIn} />} />
          </Routes>
        </div>
      ) : (
        <main className={isExam ? "exam-app-main flex-grow min-w-0" : "container mx-auto p-4 lg:p-8 flex-grow"}>
          <Routes>
            <Route path="/" element={<StudentHome name={user?.first_name || user?.username}/>}/>
            <Route path="/login" element={
              !isLoggedIn ? <Login onLoginSuccess={onLoginSuccess} /> : afterLogin
            } />
            <Route path="/register" element={
              !isLoggedIn ? <Register /> : afterLogin
            } />
            <Route path="/verify-email" element={
              !isLoggedIn ? <VerifyEmail /> : afterLogin
            } />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password/:uidb64/:token" element={<ResetPassword />} />
            <Route path="/courses" element={isLoggedIn ? <Learning isAdmin={userRole === 'admin'} /> : <CourseList />} />
            <Route path="/courses/library" element={<CourseList />} />
            <Route path="/courses/:id" element={<CourseDetail isLoggedIn={isLoggedIn} isAdmin={userRole === 'admin'} />} />
            <Route path="/lesson/:lessonId" element={
              isLoggedIn ? <LessonPage isAdmin={userRole === 'admin'} /> : <Navigate to="/login" />
            } />
            <Route path="/quiz/lesson/:lessonId" element={
              isLoggedIn ? <QuizPage /> : <Navigate to="/login" />
            } />
            <Route path="/grants" element={<Grants isLoggedIn={isLoggedIn} />} />
            <Route path="/exams" element={examPage} />
            <Route path="/exams/attempts/:attemptId" element={examPage} />
            <Route path="/exams/attempts/:attemptId/result" element={examPage} />
            <Route path="/exams/attempts/:attemptId/review" element={examPage} />
            <Route path="/profile" element={
              isLoggedIn ? <Profile /> : <Navigate to="/login" />
            } />
            <Route path="/verify/:certId" element={<VerifyCertificate />} />
            <Route path="/teacher/exam-drafts" element={isLoggedIn ? (isTeacher ? <ExamDraftPage /> : <Navigate to="/courses" />) : <Navigate to="/login" />} />
            <Route path="/teacher/question-bank" element={isLoggedIn ? (isTeacher ? <QuestionBankPage /> : <Navigate to="/courses" />) : <Navigate to="/login" />} />
            <Route path="/teacher/course/:courseId/builder" element={
              isLoggedIn ? (
                isTeacher ? <CourseBuilder /> : <Navigate to="/courses" />
              ) : <Navigate to="/login" />
            } />
            
            <Route path="/settings" element={<Settings />} />

            <Route path="/about" element={<About />} />
            {/* Админка */}
            <Route path="/admin" element={
              isLoggedIn && userRole === 'admin' ? <AdminPanel /> : <Navigate to="/login" />
            } />
            
            <Route path="/admin/stats" element={
              isLoggedIn && userRole === 'admin' ? <AdminStats /> : <Navigate to="/login" />
            } />

            <Route path="/corporate" element={<CorporatePage />} />
            

            <Route path="/corporate/dashboard" element={<CorporateDashboard />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/cookies" element={<Cookies />} />
            <Route path="/data-processing" element={<DataProcessing />} />

            <Route path="*" element={<Navigate to="/courses" />} />
          </Routes>
        </main>
      )}

      {/* 🔥 ФУТЕР 🔥 */}
      {!isExam && !isBuilder && <Footer landing={isLanding} />}
      {!isExam && !isLanding && !isLesson && <BugReportWidget />}
    </div>
  );
}

function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(!!localStorage.getItem('access'));
  const [user, setUser] = useState(null);
  const [userRole, setUserRole] = useState(null);
  const [loadingRole, setLoadingRole] = useState(isLoggedIn);

  // Теперь при логауте мы удаляем токены и сбрасываем состояние
  const handleLogout = () => {
    localStorage.removeItem('access');
    localStorage.removeItem('refresh');
    
    setUser(null);
    setIsLoggedIn(false);
    setUserRole(null);
    setLoadingRole(false);
  };

  useEffect(() => {
    window.addEventListener('auth:expired', handleLogout);
    return () => window.removeEventListener('auth:expired', handleLogout);
  }, []);

  useEffect(() => {
    let active = true;
    if (isLoggedIn) {
      setLoadingRole(true);
      api.get('users/me/')
        .then(response => { if (active) { setUser(response.data); setUserRole(response.data.role); } })
        .catch(err => {
          if (!active) return;
          console.error("Не удалось получить роль", err);
          if (err.response?.status === 401) handleLogout();
        })
        .finally(() => { if (active) setLoadingRole(false); });
    } else {
      setUserRole(null);
    }
    return () => { active = false; };
  }, [isLoggedIn]);

  const isTeacher = userRole === 'teacher' || userRole === 'admin';

  return (
    <GoogleOAuthProvider clientId="795359427397-0vumu41gldm5obb9qs5q61l7hr2vh6lg.apps.googleusercontent.com">
      <Router>
        <ToastContainer
          position="top-right"
          autoClose={5000}
          hideProgressBar={false}
          newestOnTop={false}
          closeOnClick
          rtl={false}
          pauseOnFocusLoss
          draggable
          pauseOnHover
          theme="colored"
        />
        {loadingRole ? (
          <div className="min-h-screen flex items-center justify-center" role="status" aria-label="Loading">
            <span className="loading loading-spinner loading-lg" />
          </div>
        ) : <AppLayout
          user={user}
          isLoggedIn={isLoggedIn}
          userRole={userRole}
          onLogout={handleLogout}
          isTeacher={isTeacher}
          onLoginSuccess={() => { setLoadingRole(true); setIsLoggedIn(true); }}
        />}
      </Router>
    </GoogleOAuthProvider>
  );
}

export default App;
