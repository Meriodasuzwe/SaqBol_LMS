from django.urls import path
from .views import (
    PublicGrantsView,
    SubmitQuizAttemptView,
    SubmitScenarioAttemptView,
    TeacherDashboardView,
    StudentDashboardView,
)

urlpatterns = [
    path('grants/', PublicGrantsView.as_view(), name='public-grants'),
    # Запись результатов (фронт → Django)
    path('quiz-attempt/', SubmitQuizAttemptView.as_view(), name='submit-quiz-attempt'),
    path('scenario-attempt/', SubmitScenarioAttemptView.as_view(), name='submit-scenario-attempt'),

    # Дашборды
    path('teacher/dashboard/', TeacherDashboardView.as_view(), name='teacher-dashboard'),
    path('student/dashboard/', StudentDashboardView.as_view(), name='student-dashboard'),
]