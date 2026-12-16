from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APITestCase

from .demo_seed import DEMO_EMAIL, SAMPLE_ASSIGNMENTS, SAMPLE_DOCTORS, SAMPLE_PATIENTS
from .models import Doctor, Patient, PatientDoctorMapping

REGISTER_URL = "/api/auth/register/"
LOGIN_URL = "/api/auth/login/"
PATIENTS_URL = "/api/patients/"
DOCTORS_URL = "/api/doctors/"
MAPPINGS_URL = "/api/mappings/"


class HealthcareAPITests(APITestCase):
    def register(self, email="saicharan@example.com"):
        response = self.client.post(
            REGISTER_URL,
            {"name": "Saicharan", "email": email, "password": "StrongPass@123"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        return response

    def login(self, email="saicharan@example.com"):
        response = self.client.post(
            LOGIN_URL,
            {"email": email, "password": "StrongPass@123"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("access", response.data)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
        return response.data

    def register_and_login(self, email="saicharan@example.com"):
        self.register(email)
        return self.login(email)

    def create_patient(self, name="Ravi Kumar", age=34, gender="Male"):
        response = self.client.post(
            PATIENTS_URL, {"name": name, "age": age, "gender": gender}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        return response.data

    def create_doctor(self, name="Anitha Rao", specialization="Cardiology"):
        response = self.client.post(
            DOCTORS_URL,
            {"name": name, "specialization": specialization},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        return response.data

    def test_register_login_and_duplicate_email(self):
        self.register_and_login()
        self.client.credentials()
        response = self.client.post(
            REGISTER_URL,
            {
                "name": "Copy",
                "email": "saicharan@example.com",
                "password": "StrongPass@123",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_login_wrong_password(self):
        self.register_and_login()
        self.client.credentials()
        response = self.client.post(
            LOGIN_URL,
            {"email": "saicharan@example.com", "password": "wrong-password"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_unauthenticated_access_is_rejected(self):
        for url in [PATIENTS_URL, DOCTORS_URL, MAPPINGS_URL]:
            self.assertEqual(
                self.client.get(url).status_code, status.HTTP_401_UNAUTHORIZED
            )

    def test_patient_crud_and_ownership(self):
        self.register_and_login()
        response = self.client.post(
            PATIENTS_URL,
            {
                "name": "Ravi Kumar",
                "age": 34,
                "gender": "Male",
                "phone_number": "+919876543210",
                "address": "Hyderabad",
                "medical_history": "No known allergies",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        patient_id = response.data["id"]

        self.assertEqual(len(self.client.get(PATIENTS_URL).data), 1)
        self.assertEqual(
            self.client.get(f"{PATIENTS_URL}{patient_id}/").status_code,
            status.HTTP_200_OK,
        )

        response = self.client.put(
            f"{PATIENTS_URL}{patient_id}/",
            {"name": "Ravi Kumar", "age": 35, "gender": "Male"},
            format="json",
        )
        self.assertEqual(response.data["age"], 35)

        # A second user cannot see or delete the first user's patient.
        self.register_and_login(email="other@example.com")
        self.assertEqual(len(self.client.get(PATIENTS_URL).data), 0)
        self.assertEqual(
            self.client.get(f"{PATIENTS_URL}{patient_id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(f"{PATIENTS_URL}{patient_id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )

        self.login()
        self.assertEqual(
            self.client.delete(f"{PATIENTS_URL}{patient_id}/").status_code,
            status.HTTP_204_NO_CONTENT,
        )

    def test_patient_validation(self):
        self.register_and_login()
        response = self.client.post(
            PATIENTS_URL,
            {"name": "Bad Age", "age": 999, "gender": "Male"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_doctor_crud(self):
        self.register_and_login()
        response = self.client.post(
            DOCTORS_URL,
            {
                "name": "Anitha Rao",
                "specialization": "Cardiology",
                "email": "anitha@hospital.example.com",
                "phone_number": "+919123456780",
                "experience_years": 10,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        doctor_id = response.data["id"]
        self.assertEqual(len(self.client.get(DOCTORS_URL).data), 1)
        self.assertEqual(
            self.client.get(f"{DOCTORS_URL}{doctor_id}/").status_code,
            status.HTTP_200_OK,
        )
        response = self.client.put(
            f"{DOCTORS_URL}{doctor_id}/",
            {
                "name": "Anitha Rao",
                "specialization": "Cardiology",
                "experience_years": 11,
            },
            format="json",
        )
        self.assertEqual(response.data["experience_years"], 11)
        self.assertEqual(
            self.client.delete(f"{DOCTORS_URL}{doctor_id}/").status_code,
            status.HTTP_204_NO_CONTENT,
        )

    def test_mapping_flow_and_duplicate(self):
        self.register_and_login()
        patient = self.create_patient()
        doctor = self.create_doctor()

        response = self.client.post(
            MAPPINGS_URL,
            {"patient_id": patient["id"], "doctor_id": doctor["id"]},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        mapping_id = response.data["id"]
        self.assertEqual(response.data["doctor_details"]["name"], "Anitha Rao")

        # Duplicate assignment is rejected.
        response = self.client.post(
            MAPPINGS_URL,
            {"patient": patient["id"], "doctor": doctor["id"]},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        self.assertEqual(len(self.client.get(MAPPINGS_URL).data), 1)

        # GET /api/mappings/<patient_id>/ -> doctors for that patient.
        response = self.client.get(f"{MAPPINGS_URL}{patient['id']}/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["doctor"], doctor["id"])

        self.assertEqual(
            self.client.delete(f"{MAPPINGS_URL}{mapping_id}/").status_code,
            status.HTTP_204_NO_CONTENT,
        )
        self.assertEqual(len(self.client.get(MAPPINGS_URL).data), 0)

    def test_other_users_cannot_modify_doctors_or_map_patients(self):
        self.register_and_login()
        patient = self.create_patient()
        doctor = self.create_doctor()

        self.register_and_login(email="other@example.com")
        # Doctors are visible to everyone, but only the owner can change one.
        self.assertEqual(
            self.client.get(f"{DOCTORS_URL}{doctor['id']}/").status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.put(
                f"{DOCTORS_URL}{doctor['id']}/",
                {"name": "Changed", "specialization": "Neurology"},
                format="json",
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(f"{DOCTORS_URL}{doctor['id']}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        # Another user's patient cannot be mapped or viewed through mappings.
        self.assertEqual(
            self.client.post(
                MAPPINGS_URL,
                {"patient_id": patient["id"], "doctor_id": doctor["id"]},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.get(f"{MAPPINGS_URL}{patient['id']}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )


class FrontendAndHealthTests(APITestCase):
    def test_root_serves_frontend(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertContains(response, "CareBridge")
        self.assertContains(response, "/static/frontend/app.js")
        self.assertContains(response, "/static/frontend/styles.css")

    def test_health_endpoint_returns_ok_json(self):
        response = self.client.get("/health/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["status"], "ok")


class DemoSeedTests(APITestCase):
    def setUp(self):
        get_user_model().objects.create_user(
            username=DEMO_EMAIL,
            email=DEMO_EMAIL,
            password="DemoPass@123",
            first_name="Demo",
        )

    def demo_login(self):
        response = self.client.post(
            LOGIN_URL,
            {"email": DEMO_EMAIL, "password": "DemoPass@123"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {response.data['access']}"
        )

    def test_demo_login_seeds_examples_without_duplicates(self):
        self.demo_login()
        self.assertEqual(len(self.client.get(PATIENTS_URL).data), len(SAMPLE_PATIENTS))
        self.assertEqual(len(self.client.get(DOCTORS_URL).data), len(SAMPLE_DOCTORS))
        self.assertEqual(
            len(self.client.get(MAPPINGS_URL).data), len(SAMPLE_ASSIGNMENTS)
        )

        # Logging in again must not duplicate the sample records.
        self.demo_login()
        self.assertEqual(Patient.objects.count(), len(SAMPLE_PATIENTS))
        self.assertEqual(Doctor.objects.count(), len(SAMPLE_DOCTORS))
        self.assertEqual(PatientDoctorMapping.objects.count(), len(SAMPLE_ASSIGNMENTS))

    def test_deleted_demo_examples_are_restored_on_next_login(self):
        self.demo_login()
        patient = self.client.get(PATIENTS_URL).data[0]
        doctor = self.client.get(DOCTORS_URL).data[0]
        self.assertEqual(
            self.client.delete(f"{PATIENTS_URL}{patient['id']}/").status_code,
            status.HTTP_204_NO_CONTENT,
        )
        self.assertEqual(
            self.client.delete(f"{DOCTORS_URL}{doctor['id']}/").status_code,
            status.HTTP_204_NO_CONTENT,
        )
        self.assertLess(Patient.objects.count(), len(SAMPLE_PATIENTS))

        self.demo_login()
        self.assertEqual(Patient.objects.count(), len(SAMPLE_PATIENTS))
        self.assertEqual(Doctor.objects.count(), len(SAMPLE_DOCTORS))
        self.assertEqual(PatientDoctorMapping.objects.count(), len(SAMPLE_ASSIGNMENTS))

    def test_regular_user_login_does_not_seed_examples(self):
        self.client.post(
            REGISTER_URL,
            {
                "name": "Regular",
                "email": "regular@example.com",
                "password": "StrongPass@123",
            },
            format="json",
        )
        response = self.client.post(
            LOGIN_URL,
            {"email": "regular@example.com", "password": "StrongPass@123"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(Patient.objects.count(), 0)
        self.assertEqual(Doctor.objects.count(), 0)
