from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q
from rest_framework import serializers

from .models import Doctor, Patient, PatientDoctorMapping

User = get_user_model()


class RegisterSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_email(self, value):
        value = value.strip().lower()
        if User.objects.filter(Q(username=value) | Q(email__iexact=value)).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return value

    def validate(self, attrs):
        # Validate against a temporary user so similarity checks work too.
        candidate = User(
            username=attrs["email"], email=attrs["email"], first_name=attrs["name"]
        )
        try:
            validate_password(attrs["password"], user=candidate)
        except DjangoValidationError as error:
            raise serializers.ValidationError({"password": error.messages}) from error
        return attrs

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
        # Duplicate check is done in validate() so both payload forms
        # (patient/doctor and patient_id/doctor_id) behave the same way.
        validators = []

    @staticmethod
    def _resolve(attrs, field, model):
        """Return the related object from either `<field>` or `<field>_id`."""
        instance = attrs.pop(field, None)
        instance_id = attrs.pop(f"{field}_id", None)
        if instance is None and instance_id is not None:
            instance = model.objects.filter(pk=instance_id).first()
            if instance is None:
                raise serializers.ValidationError(
                    {f"{field}_id": f"{model.__name__} not found."}
                )
        if instance is None:
            raise serializers.ValidationError(
                {field: f"This field is required (or use {field}_id)."}
            )
        return instance

    def validate(self, attrs):
        patient = self._resolve(attrs, "patient", Patient)
        doctor = self._resolve(attrs, "doctor", Doctor)

        request = self.context.get("request")
        if request is not None and patient.created_by_id != request.user.id:
            raise serializers.ValidationError(
                {"patient": "You can only assign doctors to your own patients."}
            )
        if PatientDoctorMapping.objects.filter(patient=patient, doctor=doctor).exists():
            raise serializers.ValidationError(
                "This doctor is already assigned to this patient."
            )

        attrs["patient"] = patient
        attrs["doctor"] = doctor
        return attrs
