from django.contrib import admin

from .models import Doctor, Patient, PatientDoctorMapping


@admin.register(Patient)
class PatientAdmin(admin.ModelAdmin):
    list_display = ["id", "name", "age", "gender", "created_by", "created_at"]
    search_fields = ["name", "phone_number"]


@admin.register(Doctor)
class DoctorAdmin(admin.ModelAdmin):
    list_display = ["id", "name", "specialization", "experience_years", "created_at"]
    search_fields = ["name", "specialization"]


@admin.register(PatientDoctorMapping)
class PatientDoctorMappingAdmin(admin.ModelAdmin):
    list_display = ["id", "patient", "doctor", "assigned_at"]
