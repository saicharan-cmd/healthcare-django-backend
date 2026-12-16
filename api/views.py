from django.contrib.auth import authenticate
from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from .demo_seed import ensure_demo_examples
from .models import Doctor, Patient, PatientDoctorMapping
from .serializers import (
    DoctorSerializer,
    LoginSerializer,
    PatientDoctorMappingSerializer,
    PatientSerializer,
    RegisterSerializer,
)


def user_payload(user):
    return {
        "id": user.id,
        "name": user.first_name or user.username,
        "email": user.email,
    }


class PublicAPIView(APIView):
    """Base for the unauthenticated auth endpoints."""

    permission_classes = [AllowAny]
    authentication_classes = []


class RegisterView(PublicAPIView):
    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(
            {"message": "User registered successfully.", "user": user_payload(user)},
            status=status.HTTP_201_CREATED,
        )


class LoginView(PublicAPIView):
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip().lower()
        user = authenticate(
            request, username=email, password=serializer.validated_data["password"]
        )
        if user is None:
            return Response(
                {"detail": "Invalid email or password."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        # Restore any sample records a previous demo visitor deleted.
        # No-op for every non-demo account.
        ensure_demo_examples(user)
        refresh = RefreshToken.for_user(user)
        return Response(
            {
                "message": "Login successful.",
                "access": str(refresh.access_token),
                "refresh": str(refresh),
                "user": user_payload(user),
            }
        )


class OwnedViewSet(viewsets.ModelViewSet):
    """ViewSet that stamps the logged-in user as the record owner."""

    permission_classes = [IsAuthenticated]

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class PatientViewSet(OwnedViewSet):
    """Patients are private: each user only sees/manages their own."""

    serializer_class = PatientSerializer

    def get_queryset(self):
        return Patient.objects.filter(created_by=self.request.user)


class DoctorViewSet(OwnedViewSet):
    """Doctors are visible to all users; only the owner can change one."""

    serializer_class = DoctorSerializer

    def get_queryset(self):
        if self.action in {"update", "partial_update", "destroy"}:
            return Doctor.objects.filter(created_by=self.request.user)
        return Doctor.objects.all()


class PatientDoctorMappingViewSet(viewsets.ModelViewSet):
    """
    POST   /api/mappings/                 assign a doctor to a patient
    GET    /api/mappings/                 mappings for the user's patients
    GET    /api/mappings/<patient_id>/    doctors assigned to that patient
    DELETE /api/mappings/<id>/            remove a mapping by its own id
    """

    serializer_class = PatientDoctorMappingSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ["get", "post", "delete", "head", "options"]

    def get_queryset(self):
        return PatientDoctorMapping.objects.select_related("patient", "doctor").filter(
            patient__created_by=self.request.user
        )

    def retrieve(self, request, *args, **kwargs):
        # Per the assignment, the id in GET /api/mappings/<id>/ is a patient id.
        patient = get_object_or_404(Patient, pk=kwargs["pk"], created_by=request.user)
        mappings = self.get_queryset().filter(patient=patient)
        return Response(self.get_serializer(mappings, many=True).data)
