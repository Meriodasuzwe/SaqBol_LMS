from .exam_bank_selection import BankExamReview, BankBulkReview, BankExamPool, BankExamSelection
from .exam_drafts import ExamDraftList, ExamDraftDetail
from .question_images import QuestionImageView
from .question_bank import BankList, BankDetail, BankMetadata
from .bank_import import BankImportTemplate, BankImportPreview, BankImportConfirm
from django.urls import path
from .listening import RecordingView
from .bank_materials import Materials, MaterialDetail
from .views import (
    QuizListView, # Общий список тестов, может использоваться для админки или общих целей
    QuizDetailView, # Детальный View для получения информации о конкретном тесте по его ID
    QuizByLessonView, # View для получения тестов по конкретному уроку
    QuizSubmitView, # View для сдачи теста и получения результатов
    MyQuizResultsView, # View для получения результатов тестов текущего пользователя
    GeneratePreviewView, # View для генерации превью теста
    SaveGeneratedView # View для сохранения сгенерированного теста
)
# Здесь будут определены все URL для тестов
urlpatterns = [
    path('bank/import/template/', BankImportTemplate.as_view(), name='bank-import-template'),
    path('bank/import/preview/', BankImportPreview.as_view(), name='bank-import-preview'),
    path('bank/import/confirm/', BankImportConfirm.as_view(), name='bank-import-confirm'),
    path('exam-drafts/', ExamDraftList.as_view(), name='exam-draft-list'),
    path('exam-drafts/<int:pk>/', ExamDraftDetail.as_view(), name='exam-draft-detail'),
    path('bank/exam-pool/', BankExamPool.as_view(), name='bank-exam-pool'),
    path('bank/exam-selection/', BankExamSelection.as_view(), name='bank-exam-selection'),
    path('bank/exam-review/', BankBulkReview.as_view(), name='bank-bulk-review'),
    path('bank/<int:pk>/exam-review/', BankExamReview.as_view(), name='bank-exam-review'),
    path('bank/images/<uuid:pk>/', QuestionImageView.as_view()),
    path('bank/materials/', Materials.as_view()),
    path('bank/materials/<uuid:pk>/', MaterialDetail.as_view()),
    path('bank/', BankList.as_view(), name='question-bank'),
    path('bank/topics/', BankMetadata.as_view(), name='question-bank-topics'),
    path('bank/<int:pk>/', BankDetail.as_view(), name='question-bank-detail'),
    # Общий путь для получения всех тестов, может использоваться для админки или общих целей. Этот путь будет обрабатывать URL вида: quizzes/
    path('', QuizListView.as_view(), name='quiz-list'),
    
    # Новый путь для получения тестов по конкретному уроку. Этот путь будет обрабатывать URL вида: quizzes/lesson/<lesson_id>/
    path('lesson/<int:lesson_id>/', QuizByLessonView.as_view(), name='quiz-by-lesson'),
    
    # Путь для получения детальной информации о конкретном тесте по его ID. Этот путь будет обрабатывать URL вида: quizzes/<quiz_id>/
    path('<int:pk>/', QuizDetailView.as_view(), name='quiz-detail'),
    path('<int:quiz_id>/submit/', QuizSubmitView.as_view(), name='quiz-submit'),
    path('my-results/', MyQuizResultsView.as_view(), name='my-results'),
    
    # Путь для генерации превью теста. Этот путь будет обрабатывать URL вида: quizzes/generate-preview/
    path('generate-preview/', GeneratePreviewView.as_view(), name='generate-preview'),
    path('<int:quiz_id>/audio/<uuid:recording_id>/', RecordingView.as_view()),
    path('save-generated/', SaveGeneratedView.as_view(), name='save-generated'),
]
