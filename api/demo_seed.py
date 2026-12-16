"""Sample records for the shared demo account.

The demo login is public, so visitors can edit or delete these records
while testing CRUD. ``ensure_demo_examples`` is idempotent: it recreates
any missing sample patient, doctor, or assignment without duplicating
the ones that still exist, so the next demo login always starts from a
full, realistic-looking dashboard.
"""

from .models import Doctor, Patient, PatientDoctorMapping

DEMO_EMAIL = "demo@healthcare.example.com"

SAMPLE_PATIENTS = [
    {
        "name": "Ravi Kumar",
        "age": 34,
        "gender": "Male",
        "phone_number": "+919876543210",
        "address": "Hyderabad, Telangana",
        "medical_history": "Sample demo record — mild hypertension, under regular review.",
    },
    {
        "name": "Priya Sharma",
        "age": 28,
        "gender": "Female",
        "phone_number": "+919876543211",
        "address": "Bengaluru, Karnataka",
        "medical_history": "Sample demo record — seasonal allergies, no known drug allergies.",
    },
    {
        "name": "Arjun Reddy",
        "age": 45,
        "gender": "Male",
        "phone_number": "+919876543212",
        "address": "Karimnagar, Telangana",
        "medical_history": "Sample demo record — type 2 diabetes, managed with medication and diet.",
    },
    {
        "name": "Sneha Patel",
        "age": 31,
        "gender": "Female",
        "phone_number": "+919876543213",
        "address": "Pune, Maharashtra",
        "medical_history": "Sample demo record — recovering from a knee injury, physiotherapy ongoing.",
    },
    {
        "name": "Kiran Verma",
        "age": 52,
        "gender": "Male",
        "phone_number": "+919876543214",
        "address": "Chennai, Tamil Nadu",
        "medical_history": "Sample demo record — high cholesterol, annual cardiac check-up due.",
    },
    {
        "name": "Ananya Iyer",
        "age": 24,
        "gender": "Female",
        "phone_number": "+919876543215",
        "address": "Hyderabad, Telangana",
        "medical_history": "Sample demo record — migraine history, no regular medication.",
    },
]

SAMPLE_DOCTORS = [
    {
        "name": "Anitha Rao",
        "specialization": "Cardiology",
        "email": "anitha.rao@hospital.example.com",
        "phone_number": "+919123456780",
        "experience_years": 12,
    },
    {
        "name": "Vikram Singh",
        "specialization": "General Medicine",
        "email": "vikram.singh@hospital.example.com",
        "phone_number": "+919123456781",
        "experience_years": 9,
    },
    {
        "name": "Meera Nair",
        "specialization": "Dermatology",
        "email": "meera.nair@hospital.example.com",
        "phone_number": "+919123456782",
        "experience_years": 7,
    },
    {
        "name": "Rahul Mehta",
        "specialization": "Orthopedics",
        "email": "rahul.mehta@hospital.example.com",
        "phone_number": "+919123456783",
        "experience_years": 11,
    },
    {
        "name": "Kavitha Reddy",
        "specialization": "Pediatrics",
        "email": "kavitha.reddy@hospital.example.com",
        "phone_number": "+919123456784",
        "experience_years": 8,
    },
    {
        "name": "Arun Kumar",
        "specialization": "Neurology",
        "email": "arun.kumar@hospital.example.com",
        "phone_number": "+919123456785",
        "experience_years": 14,
    },
]

# (patient name, doctor name) pairs assigned in the demo dashboard.
SAMPLE_ASSIGNMENTS = [
    ("Ravi Kumar", "Anitha Rao"),
    ("Ravi Kumar", "Vikram Singh"),
    ("Priya Sharma", "Meera Nair"),
    ("Arjun Reddy", "Vikram Singh"),
    ("Arjun Reddy", "Anitha Rao"),
    ("Sneha Patel", "Rahul Mehta"),
    ("Kiran Verma", "Anitha Rao"),
    ("Ananya Iyer", "Arun Kumar"),
]


def ensure_demo_examples(user):
    """Recreate any missing sample records for the demo account.

    Safe to call on every demo login: existing records are matched by
    name (and specialization for doctors) and left untouched, so nothing
    is duplicated and visitor edits to surviving records are preserved.
    """
    if user.email.strip().lower() != DEMO_EMAIL:
        return

    patients = {}
    for data in SAMPLE_PATIENTS:
        patient, _ = Patient.objects.get_or_create(
            created_by=user, name=data["name"], defaults=data
        )
        patients[data["name"]] = patient

    doctors = {}
    for data in SAMPLE_DOCTORS:
        doctor, _ = Doctor.objects.get_or_create(
            created_by=user,
            name=data["name"],
            specialization=data["specialization"],
            defaults=data,
        )
        doctors[data["name"]] = doctor

    for patient_name, doctor_name in SAMPLE_ASSIGNMENTS:
        PatientDoctorMapping.objects.get_or_create(
            patient=patients[patient_name], doctor=doctors[doctor_name]
        )
