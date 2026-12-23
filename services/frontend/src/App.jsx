import ExamDraftPage from './question-bank/ExamDraftPage';
import QuestionBankPage from './question-bank/QuestionBankPage';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, Link } from 'react-router-dom';
import { useState, useEffect } from 'react';
import api from './api';

import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { useTranslation } from 'react-i18next'; 

import { GoogleOAuthProvider } from '@react-oauth/google';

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

function AppLayout({ isLoggedIn, userRole, onLogout, isTeacher, onLoginSuccess }) {
  const location = useLocation();
  const isLanding = location.pathname === '/';
  const isLesson = location.pathname.startsWith('/lesson/');
  const isExam = location.pathname === '/exams' || location.pathname.startsWith('/exams/');
  const authState = examReturnState(location.state);
  const afterLogin = <Navigate replace to={authState?.examReturn ?? '/courses'} />;
  const examPage = isLoggedIn ? <ExamPage /> : (
    <Navigate replace to="/login" state={{ examReturn: location.pathname + location.search }} />
  );
  
  const { t } = useTranslation(); 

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
      {!isExam && !isLanding && <footer className="bg-slate-900 text-slate-400 mt-auto" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
        <div className="max-w-7xl mx-auto px-6 md:px-10 py-14">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-10 mb-12">
            <div className="md:col-span-1">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center flex-shrink-0">
                  <span className="text-white font-black text-xs">SQ</span>
                </div>
                <span className="font-extrabold text-white text-base tracking-tight">SaqBol <span className="font-normal text-slate-400">LMS</span></span>
              </div>
              <p className="text-sm leading-relaxed text-slate-500">
                {t('footer.desc')}
              </p>
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-4">{t('footer.col1Title')}</p>
              <ul className="space-y-3 text-sm">
                <li><Link to="/courses/library" className="hover:text-white transition-colors">{t('footer.navCatalog')}</Link></li>
                <li><Link to="/#tracks" className="hover:text-white transition-colors">{t('footer.navTracks')}</Link></li>
                <li><Link to="/#features" className="hover:text-white transition-colors">{t('footer.navFeatures')}</Link></li>
                <li><Link to="/register" state={authState} className="hover:text-white transition-colors">{t('footer.navStart')}</Link></li>
              </ul>
              
            </div>
            
            
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-4">{t('footer.col2Title')}</p>
              <ul className="space-y-3 text-sm">
                {/* Внутренняя ссылка на страницу Обо мне */}
                <li><Link to="/about" className="hover:text-white transition-colors">{t('footer.navAbout')}</Link></li>
                {/* Внешние ссылки на соцсети */}
                <li><a href="https://github.com/Meriodasuzwe/SaqBol_LMS" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">{t('footer.navBlog')}</a></li>
                <li><a href="https://www.linkedin.com/in/rakhat-aliyev-3a9a2026b/" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">{t('footer.navCareers')}</a></li>
                <li><a href="https://t.me/zulficar1" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">{t('footer.navContact')}</a></li>
              </ul>
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-4">{t('footer.col3Title')}</p>
              <ul className="space-y-3 text-sm">
                <li><Link to="/privacy" className="hover:text-white transition-colors">{t('footer.navPrivacy')}</Link></li>
                <li><Link to="/terms" className="hover:text-white transition-colors">{t('footer.navTerms')}</Link></li>
                <li><Link to="/data-processing" className="hover:text-white transition-colors">{t('footer.navData')}</Link></li>
                <li><Link to="/cookies" className="hover:text-white transition-colors">{t('footer.navCookies')}</Link></li>
              </ul>
            </div>
          </div>
          <div className="pt-8 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-xs text-slate-600">{t('footer.copyright')}</p>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span>{t('footer.country')}</span>
              <span>·</span>
              <a href="mailto:dev.saqbol@gmail.com" className="hover:text-slate-400 transition-colors">dev.saqbol@gmail.com</a>
            </div>
          </div>
        </div>
      </footer>}
      {!isExam && !isLanding && !isLesson && <BugReportWidget />}
    </div>
  );
}

function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(!!localStorage.getItem('access'));
  const [userRole, setUserRole] = useState(null);
  const [loadingRole, setLoadingRole] = useState(isLoggedIn);

  // Теперь при логауте мы удаляем токены и сбрасываем состояние
  const handleLogout = () => {
    localStorage.removeItem('access');
    localStorage.removeItem('refresh');
    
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
        .then(response => { if (active) setUserRole(response.data.role); })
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
