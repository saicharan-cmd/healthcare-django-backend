# Healthcare Backend — Django Assignment

A healthcare backend built with **Django**, **Django REST Framework (DRF)**,
**PostgreSQL**, and **JWT authentication** (`djangorestframework-simplejwt`).
Users register and log in, then manage patient and doctor records and assign
doctors to patients.

**Live API:** https://healthcare-backend-3r6q.onrender.com
(health check `GET /`; free Render instance, so the first request after idle
can take ~50 seconds to wake up)

## Tech stack

- Python 3.10+
- Django 5.x
- Django REST Framework
- djangorestframework-simplejwt (JWT auth)
- PostgreSQL (via `psycopg2-binary`)
- Environment variables via `python-dotenv` (`.env` file)

## Project structure

```
healthcare-django-backend/
├── config/                  # Project settings, root URLs, WSGI/ASGI
│   ├── settings.py          # Env-based config, PostgreSQL, DRF + JWT setup
│   └── urls.py
├── api/
│   ├── models.py            # Patient, Doctor, PatientDoctorMapping
│   ├── serializers.py       # Validation + serialization
│   ├── views.py             # Register/Login views + ViewSets
│   ├── urls.py              # /api/auth/... and router endpoints
│   ├── admin.py
│   ├── tests.py             # API tests (auth, CRUD, ownership, mapping)
│   └── migrations/
├── docker-compose.yml       # PostgreSQL for local development
├── .env.example
├── requirements.txt
└── manage.py
```

## Setup

### 1. Clone / unzip and create a virtual environment

```bash
cd healthcare-django-backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` if your PostgreSQL credentials differ. Sensitive values
(`SECRET_KEY`, database password) are read from the environment, never
hard-coded.

### 3. Start PostgreSQL

Option A — Docker (recommended):

```bash
docker compose up -d
```

This starts PostgreSQL 16 with database `healthcare_db`, user
`healthcare_user`, password `healthcare_password` on port `5432`, matching
`.env.example`.

Option B — local PostgreSQL:

```sql
CREATE DATABASE healthcare_db;
CREATE USER healthcare_user WITH PASSWORD 'healthcare_password';
GRANT ALL PRIVILEGES ON DATABASE healthcare_db TO healthcare_user;
```

> Quick smoke test without PostgreSQL: set `USE_SQLITE=True` in `.env`.
> PostgreSQL remains the default and the intended database.

### 4. Migrate and run

```bash
python manage.py migrate
python manage.py runserver
```

API base URL: `http://127.0.0.1:8000/api/`
Health check: `GET http://127.0.0.1:8000/`

### 5. Run tests

```bash
python manage.py test
```

## Authentication

All patient, doctor, and mapping endpoints require a JWT access token:

```
Authorization: Bearer <access_token>
```

### Register — `POST /api/auth/register/`

```json
{
  "name": "Saicharan",
  "email": "saicharan@example.com",
  "password": "StrongPass@123"
}
```

Response `201`:

```json
{
  "message": "User registered successfully.",
  "user": { "id": 1, "name": "Saicharan", "email": "saicharan@example.com" }
}
```

Duplicate email or a weak password returns `400` with field errors.

### Login — `POST /api/auth/login/`

```json
{ "email": "saicharan@example.com", "password": "StrongPass@123" }
```

Response `200`:

```json
{
  "message": "Login successful.",
  "access": "<jwt-access-token>",
  "refresh": "<jwt-refresh-token>",
  "user": { "id": 1, "name": "Saicharan", "email": "saicharan@example.com" }
}
```

Wrong credentials return `401`. Access tokens last 60 minutes, refresh
tokens 7 days.

## API endpoints

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register/` | No | Register with name, email, password |
| POST | `/api/auth/login/` | No | Log in, returns JWT access + refresh |
| POST | `/api/patients/` | Yes | Add a patient |
| GET | `/api/patients/` | Yes | List patients created by the logged-in user |
| GET | `/api/patients/<id>/` | Yes | Patient details (own patients only) |
| PUT | `/api/patients/<id>/` | Yes | Update a patient |
| DELETE | `/api/patients/<id>/` | Yes | Delete a patient |
| POST | `/api/doctors/` | Yes | Add a doctor |
| GET | `/api/doctors/` | Yes | List all doctors |
| GET | `/api/doctors/<id>/` | Yes | Doctor details |
| PUT | `/api/doctors/<id>/` | Yes | Update a doctor |
| DELETE | `/api/doctors/<id>/` | Yes | Delete a doctor |
| POST | `/api/mappings/` | Yes | Assign a doctor to a patient |
| GET | `/api/mappings/` | Yes | List all patient–doctor mappings |
| GET | `/api/mappings/<patient_id>/` | Yes | Doctors assigned to a patient |
| DELETE | `/api/mappings/<id>/` | Yes | Remove a mapping by mapping id |

Unauthenticated requests to protected endpoints return `401`.

### Patient fields

```json
{
  "name": "Ravi Kumar",
  "age": 34,
  "gender": "Male",
  "phone_number": "+919876543210",
  "address": "Hyderabad",
  "medical_history": "No known allergies"
}
```

`name`, `age` (0–150), and `gender` (`Male` / `Female` / `Other`) are
required; the rest are optional. Patients are private: a user can only
list, view, update, and delete patients they created (another user's
patient returns `404`).

### Doctor fields

```json
{
  "name": "Anitha Rao",
  "specialization": "Cardiology",
  "email": "anitha@hospital.example.com",
  "phone_number": "+919123456780",
  "experience_years": 10
}
```

`name` and `specialization` are required; the rest are optional.

### Mapping fields

Either form is accepted:

```json
{ "patient": 1, "doctor": 1 }
```

```json
{ "patient_id": 1, "doctor_id": 1 }
```

Assigning the same doctor to the same patient twice returns `400`
(enforced by a database unique constraint and serializer validation).
Mapping responses include nested `patient_details` and `doctor_details`.

## Example flow (curl)

```bash
# 1. Register
curl -X POST http://127.0.0.1:8000/api/auth/register/ \
  -H "Content-Type: application/json" \
  -d '{"name":"Saicharan","email":"saicharan@example.com","password":"StrongPass@123"}'

# 2. Login and copy the "access" token
curl -X POST http://127.0.0.1:8000/api/auth/login/ \
  -H "Content-Type: application/json" \
  -d '{"email":"saicharan@example.com","password":"StrongPass@123"}'

TOKEN="<paste-access-token>"

# 3. Create a patient and a doctor
curl -X POST http://127.0.0.1:8000/api/patients/ \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"name":"Ravi Kumar","age":34,"gender":"Male"}'

curl -X POST http://127.0.0.1:8000/api/doctors/ \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"name":"Anitha Rao","specialization":"Cardiology","experience_years":10}'

# 4. Assign the doctor to the patient (use the ids returned above)
curl -X POST http://127.0.0.1:8000/api/mappings/ \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"patient_id":1,"doctor_id":1}'

# 5. Doctors assigned to patient 1
curl http://127.0.0.1:8000/api/mappings/1/ -H "Authorization: Bearer $TOKEN"
```

A ready-to-import Postman collection is included:
`Healthcare_API.postman_collection.json` (set the `base_url` and `token`
variables after logging in).

## Deploy free (Render + Neon PostgreSQL, no card)

The repo includes `render.yaml` (Render Blueprint) and `build.sh`, so
deployment is mostly clicking through two free dashboards:

1. **Push this project to GitHub** (public or private repo).
2. **Create a free PostgreSQL database on [Neon](https://neon.tech)**
   (new project, e.g. `healthcare`). Copy its connection string — it looks
   like `postgresql://user:password@host/dbname?sslmode=require`.
   Keep it secret; never commit it or paste it in chat.
   Neon free is preferred over Render's free Postgres, which expires.
3. **On [Render](https://render.com): New → Blueprint**, connect the GitHub
   repo. Render reads `render.yaml` and creates a free Python web service
   named `healthcare-backend`.
4. When Render asks for `DATABASE_URL`, paste the Neon connection string.
   `SECRET_KEY` is generated automatically and `DEBUG=False` is preset.
5. Deploy. The start command runs migrations automatically, then starts
   Gunicorn. Your API is live at
   `https://healthcare-backend.onrender.com/api/...`
   (health check: `GET /`).

Notes:

- Render free web services spin down when idle, so the first request after
  a break can take ~50 seconds. That's normal on the free plan.
- Static files (Django admin) are served by WhiteNoise; `build.sh` runs
  `collectstatic` during the Render build.
- To create an admin user after deploying, use Render's Shell tab:
  `python manage.py createsuperuser`.

## Design notes

- **Email as username** — registration stores the email as both username and
  email, so login is simply email + password.
- **Patient ownership** — `Patient.created_by` is set from the JWT user and
  every patient query is filtered by it, so users never see each other's
  patients.
- **Validation & errors** — DRF serializers validate input (age range,
  gender choices, phone format, password strength, duplicate email/mapping)
  and return standard `400` field errors; missing records return `404`,
  bad credentials `401`.
- **Environment config** — `SECRET_KEY`, `DEBUG`, `ALLOWED_HOSTS`, and all
  database settings come from `.env` / environment variables. A
  `DATABASE_URL` is also supported for hosted PostgreSQL (Render, Neon, …).
- **Django ORM only** — all database access goes through models/migrations;
  no raw SQL.
