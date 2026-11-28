import { StudioProvider, useStudio } from './context/StudioContext';
import { ToastContainer } from './components/Toast';
import { LandingPage } from './pages/LandingPage';
import { DashboardPage } from './pages/DashboardPage';
import { NewProjectPage } from './pages/NewProjectPage';
import { UploadPage } from './pages/UploadPage';
import { RecorderPage } from './pages/RecorderPage';
import { AnalysisPage } from './pages/AnalysisPage';
import { ClipsPage } from './pages/ClipsPage';
import { ClipEditorPage } from './pages/ClipEditorPage';
import { SubtitleEditorPage } from './pages/SubtitleEditorPage';
import { ExportPage } from './pages/ExportPage';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';
import { PrivacyPage } from './pages/PrivacyPage';

function AppRouter() {
  const { currentPage, toasts, dismissToast } = useStudio();

  const renderPage = () => {
    switch (currentPage) {
      case 'landing':
        return <LandingPage />;
      case 'dashboard':
        return <DashboardPage />;
      case 'new-project':
        return <NewProjectPage />;
      case 'upload':
        return <UploadPage />;
      case 'recorder':
        return <RecorderPage />;
      case 'analysis':
        return <AnalysisPage />;
      case 'clips':
        return <ClipsPage />;
      case 'editor':
        return <ClipEditorPage />;
      case 'subtitles':
        return <SubtitleEditorPage />;
      case 'export':
        return <ExportPage />;
      case 'history':
        return <HistoryPage />;
      case 'settings':
        return <SettingsPage />;
      case 'privacy':
        return <PrivacyPage />;
      default:
        return <LandingPage />;
    }
  };

  return (
    <>
      {renderPage()}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <StudioProvider>
      <AppRouter />
    </StudioProvider>
  );
}
