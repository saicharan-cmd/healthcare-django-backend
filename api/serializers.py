from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from .models import Doctor, Patient, PatientDoctorMapping

User = get_user_model()


class RegisterSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_email(self, value):
        value = value.strip().lower()
        if User.objects.filter(username=value).exists() or User.objects.filter(
            email__iexact=value
        ).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return value

    def validate_password(self, value):
        validate_password(value)
        return value

    def create(self, validated_data):
        # Email doubles as the username, so login is email + password.
        return User.objects.create_user(
            username=validated_data["email"],
            email=validated_data["email"],
            password=validated_data["password"],
            first_name=validated_data["name"],
        )


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)


class PatientSerializer(serializers.ModelSerializer):
    created_by = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = Patient
        fields = [
            "id",
            "name",
            "age",
            "gender",
            "phone_number",
            "address",
            "medical_history",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_by", "created_at", "updated_at"]


class DoctorSerializer(serializers.ModelSerializer):
    created_by = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = Doctor
        fields = [
            "id",
            "name",
            "specialization",
            "email",
            "phone_number",
            "experience_years",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_by", "created_at", "updated_at"]


class PatientDoctorMappingSerializer(serializers.ModelSerializer):
    # Accept both {"patient": 1, "doctor": 2} and
    # {"patient_id": 1, "doctor_id": 2} on create.
    patient = serializers.PrimaryKeyRelatedField(
        queryset=Patient.objects.all(), required=False
    )
    doctor = serializers.PrimaryKeyRelatedField(
        queryset=Doctor.objects.all(), required=False
    )
    patient_id = serializers.IntegerField(write_only=True, required=False)
    doctor_id = serializers.IntegerField(write_only=True, required=False)
    patient_details = PatientSerializer(source="patient", read_only=True)
    doctor_details = DoctorSerializer(source="doctor", read_only=True)

    class Meta:
        model = PatientDoctorMapping
        fields = [
            "id",
            "patient",
            "doctor",
            "patient_id",
            "doctor_id",
            "patient_details",
            "doctor_details",
            "assigned_at",
        ]
        read_only_fields = ["id", "assigned_at"]
        # Duplicate check is done in validate() so both patient/doctor and
        # patient_id/doctor_id payloads are handled the same way.
        validators = []

    def validate(self, attrs):
        patient = attrs.pop("patient", None)
        doctor = attrs.pop("doctor", None)
        patient_id = attrs.pop("patient_id", None)
        doctor_id = attrs.pop("doctor_id", None)

        if patient is None and patient_id is not None:
            patient = Patient.objects.filter(pk=patient_id).first()
            if patient is None:
                raise serializers.ValidationError(
                    {"patient_id": "Patient not found."}
                )
        if doctor is None and doctor_id is not None:
            doctor = Doctor.objects.filter(pk=doctor_id).first()
            if doctor is None:
                raise serializers.ValidationError({"doctor_id": "Doctor not found."})

        if patient is None:
            raise serializers.ValidationError(
                {"patient": "This field is required (or use patient_id)."}
            )
        if doctor is None:
            raise serializers.ValidationError(
                {"doctor": "This field is required (or use doctor_id)."}
            )

        if PatientDoctorMapping.objects.filter(patient=patient, doctor=doctor).exists():
            raise serializers.ValidationError(
                "This doctor is already assigned to this patient."
            )

        attrs["patient"] = patient
        attrs["doctor"] = doctor
        return attrs
