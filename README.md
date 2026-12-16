# Healthcare Backend

A healthcare app with a web frontend and REST API for managing users,
patients, doctors, and patient-doctor assignments.
Live: https://healthcare-backend-3r6q.onrender.com

## Key Features

- Web frontend (CareBridge) served by Django at `/` — dashboard, patients,
  doctors, and assignments, with a one-tap demo login. The demo account
  starts with sample patients, doctors, and assignments, and any sample
  records a visitor deletes are restored on the next demo login
- User registration and login with JWT authentication
- Patient CRUD, private to the user who created each patient
- Doctor CRUD, visible to all authenticated users
- Patient-doctor assignment, listing, and removal
- Input validation and standard HTTP error responses
- PostgreSQL storage with environment-based configuration

## Tech Stack

- Python, Django, Django REST Framework
- Vanilla HTML/CSS/JavaScript frontend (no build step), served as Django
  template + static files on the same origin as the API
- djangorestframework-simplejwt
- PostgreSQL
- Gunicorn and WhiteNoise (production serving)

## Installation and Setup

On Windows, double-click `setup-and-run.bat`. It creates the virtual
environment, installs dependencies, creates `.env`, creates the PostgreSQL
user/database, runs migrations, and starts the server. After that first
setup, double-click `run.bat` to start the server again. (`setup.bat` /
`setup.ps1` do setup only, without starting the server.)

Manual setup:

```bash
git clone https://github.com/saicharan-cmd/healthcare-django-backend.git
cd healthcare-django-backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
docker compose up -d
```

`docker compose up -d` starts a local PostgreSQL database matching
`.env.example`. To use an existing PostgreSQL database instead, set
`DATABASE_URL` (or the `DB_*` values) in `.env`.

## Run the Project

```bash
python manage.py migrate
python manage.py runserver
```

Open `http://127.0.0.1:8000/` for the frontend. The API runs at
`http://127.0.0.1:8000/api/` and a health check at `/health/`. Register at
`POST /api/auth/register/`, log in at `POST /api/auth/login/`, then send the
returned access token as `Authorization: Bearer <token>` on patient, doctor,
and mapping requests.

Run the tests with:

```bash
python manage.py test
```
