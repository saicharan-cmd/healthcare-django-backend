from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    DoctorViewSet,
    LoginView,
    PatientDoctorMappingViewSet,
    PatientViewSet,
    RegisterView,
)

router = DefaultRouter()
router.register(r"patients", PatientViewSet, basename="patient")
router.register(r"doctors", DoctorViewSet, basename="doctor")
router.register(r"mappings", PatientDoctorMappingViewSet, basename="mapping")

urlpatterns = [
    path("auth/register/", RegisterView.as_view(), name="register"),
    path("auth/login/", LoginView.as_view(), name="login"),
    path("", include(router.urls)),
]
