from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APITestCase

User = get_user_model()

REGISTER_URL = "/api/auth/register/"
LOGIN_URL = "/api/auth/login/"
PATIENTS_URL = "/api/patients/"
DOCTORS_URL = "/api/doctors/"
MAPPINGS_URL = "/api/mappings/"


class HealthcareAPITests(APITestCase):
    def register_and_login(self, email="saicharan@example.com"):
        response = self.client.post(
            REGISTER_URL,
            {"name": "Saicharan", "email": email, "password": "StrongPass@123"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        response = self.client.post(
            LOGIN_URL,
            {"email": email, "password": "StrongPass@123"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("access", response.data)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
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
            self.assertEqual(self.client.get(url).status_code, status.HTTP_401_UNAUTHORIZED)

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

        self.register_and_login(email="owner2@example.com")
        # Back as a fresh owner flow: create then delete own patient.
        created = self.client.post(
            PATIENTS_URL,
            {"name": "Meena", "age": 28, "gender": "Female"},
            format="json",
        )
        self.assertEqual(
            self.client.delete(f"{PATIENTS_URL}{created.data['id']}/").status_code,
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
            {"name": "Anitha Rao", "specialization": "Cardiology", "experience_years": 11},
            format="json",
        )
        self.assertEqual(response.data["experience_years"], 11)
        self.assertEqual(
            self.client.delete(f"{DOCTORS_URL}{doctor_id}/").status_code,
            status.HTTP_204_NO_CONTENT,
        )

    def test_mapping_flow_and_duplicate(self):
        self.register_and_login()
        patient = self.client.post(
            PATIENTS_URL,
            {"name": "Ravi Kumar", "age": 34, "gender": "Male"},
            format="json",
        ).data
        doctor = self.client.post(
            DOCTORS_URL,
            {"name": "Anitha Rao", "specialization": "Cardiology"},
            format="json",
        ).data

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
