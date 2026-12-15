from django.contrib.auth import authenticate, get_user_model
from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from .models import Doctor, Patient, PatientDoctorMapping
from .serializers import (
    DoctorSerializer,
    LoginSerializer,
    PatientDoctorMappingSerializer,
    PatientSerializer,
    RegisterSerializer,
)

User = get_user_model()


def user_payload(user):
    return {"id": user.id, "name": user.first_name or user.username, "email": user.email}


class RegisterView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(
            {"message": "User registered successfully.", "user": user_payload(user)},
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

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
        refresh = RefreshToken.for_user(user)
        return Response(
            {
                "message": "Login successful.",
                "access": str(refresh.access_token),
                "refresh": str(refresh),
                "user": user_payload(user),
            },
            status=status.HTTP_200_OK,
        )


class PatientViewSet(viewsets.ModelViewSet):
    """Patients are private: each user only sees/manages their own."""

    serializer_class = PatientSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Patient.objects.filter(created_by=self.request.user)

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class DoctorViewSet(viewsets.ModelViewSet):
    serializer_class = DoctorSerializer
    permission_classes = [IsAuthenticated]
    queryset = Doctor.objects.all()

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class PatientDoctorMappingViewSet(viewsets.ModelViewSet):
    """
    POST   /api/mappings/                 assign a doctor to a patient
    GET    /api/mappings/                 all mappings
    GET    /api/mappings/<patient_id>/    doctors assigned to that patient
    DELETE /api/mappings/<id>/            remove a mapping by its own id
    """

    serializer_class = PatientDoctorMappingSerializer
    permission_classes = [IsAuthenticated]
    queryset = PatientDoctorMapping.objects.select_related("patient", "doctor").all()
    http_method_names = ["get", "post", "delete", "head", "options"]

    def retrieve(self, request, *args, **kwargs):
        # Per the assignment, the id in GET /api/mappings/<id>/ is a patient id.
        patient = get_object_or_404(Patient, pk=kwargs["pk"])
        mappings = self.get_queryset().filter(patient=patient)
        serializer = self.get_serializer(mappings, many=True)
        return Response(serializer.data)
