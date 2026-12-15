<#
.SYNOPSIS
    One-time local setup for the Healthcare Backend on Windows.

.DESCRIPTION
    Creates a virtual environment, installs dependencies, creates .env if
    needed, creates the PostgreSQL user/database from the .env values
    (asking once for the PostgreSQL admin "postgres" password), and runs
    migrations. Safe to run more than once.

.EXAMPLE
    .\setup.ps1
    .\setup.ps1 -RunServer
#>
param(
    [switch]$RunServer,
    [switch]$SkipDatabase
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

function Write-Step($Message) {
    Write-Host ""
    Write-Host "==> $Message" -ForegroundColor Cyan
}

function Assert-LastExit($Message) {
    if ($LASTEXITCODE -ne 0) {
        throw $Message
    }
}

function Get-EnvValue($Name, $Default) {
    if (Test-Path ".env") {
        foreach ($line in Get-Content ".env") {
            if ($line -match "^\s*$Name\s*=\s*(.+?)\s*$") {
                return $Matches[1].Trim('"').Trim("'")
            }
        }
    }
    return $Default
}

function ConvertTo-SqlLiteral($Value) {
    return "'" + $Value.Replace("'", "''") + "'"
}

function ConvertTo-SqlIdentifier($Value) {
    return '"' + $Value.Replace('"', '""') + '"'
}

# --- Python -------------------------------------------------------------
Write-Step "Checking Python"
$pythonCommand = $null
$pythonArgs = @()
if (Get-Command py -ErrorAction SilentlyContinue) {
    $pythonCommand = "py"
    $pythonArgs = @("-3")
}
elseif (Get-Command python -ErrorAction SilentlyContinue) {
    $pythonCommand = "python"
}
else {
    throw "Python was not found. Install Python 3.10+ from https://www.python.org/downloads/ and run setup again."
}
& $pythonCommand @pythonArgs --version
Assert-LastExit "Python could not be started."
& $pythonCommand @pythonArgs -c "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)"
Assert-LastExit "Python 3.10 or newer is required. Install it from https://www.python.org/downloads/ and run setup again."

# --- Virtual environment and dependencies -------------------------------
Write-Step "Creating virtual environment (venv)"
if (-not (Test-Path "venv\Scripts\python.exe")) {
    & $pythonCommand @pythonArgs -m venv venv
    Assert-LastExit "Failed to create the virtual environment."
}
$venvPython = Join-Path $PSScriptRoot "venv\Scripts\python.exe"

Write-Step "Installing dependencies"
& $venvPython -m pip install --upgrade pip
Assert-LastExit "Failed to upgrade pip."
& $venvPython -m pip install -r requirements.txt
Assert-LastExit "Failed to install dependencies from requirements.txt."

# --- Environment file -----------------------------------------------------
Write-Step "Checking .env"
if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "Created .env from .env.example"
}
else {
    Write-Host ".env already exists, keeping it"
}

$dbName = Get-EnvValue "DB_NAME" "healthcare_db"
$dbUser = Get-EnvValue "DB_USER" "healthcare_user"
$dbPassword = Get-EnvValue "DB_PASSWORD" "healthcare_password"
$dbHost = Get-EnvValue "DB_HOST" "localhost"
$dbPort = Get-EnvValue "DB_PORT" "5432"
$databaseUrl = Get-EnvValue "DATABASE_URL" ""

# --- PostgreSQL user and database -----------------------------------------
if ($SkipDatabase) {
    Write-Step "Skipping PostgreSQL setup (-SkipDatabase)"
}
elseif ($databaseUrl) {
    Write-Step "DATABASE_URL is set in .env, skipping local PostgreSQL setup"
}
else {
    Write-Step "Setting up PostgreSQL user '$dbUser' and database '$dbName'"

    $psql = $null
    $psqlCommand = Get-Command psql -ErrorAction SilentlyContinue
    if ($psqlCommand) {
        $psql = $psqlCommand.Source
    }
    else {
        $found = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" `
            -ErrorAction SilentlyContinue |
            Sort-Object FullName -Descending |
            Select-Object -First 1
        if ($found) {
            $psql = $found.FullName
        }
    }
    if (-not $psql) {
        throw "psql was not found. Install PostgreSQL from https://www.postgresql.org/download/windows/ (keep the Command Line Tools option), then run setup again. Or start the Docker database with: docker compose up -d"
    }
    Write-Host "Using psql: $psql"

    $adminPassword = Read-Host "Enter the PostgreSQL admin (postgres) password" -AsSecureString
    $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
        [Runtime.InteropServices.Marshal]::SecureStringToBSTR($adminPassword)
    )

    $userLiteral = ConvertTo-SqlLiteral $dbUser
    $passwordLiteral = ConvertTo-SqlLiteral $dbPassword
    $dbIdentifier = ConvertTo-SqlIdentifier $dbName
    $userIdentifier = ConvertTo-SqlIdentifier $dbUser

    try {
        $env:PGPASSWORD = $plainPassword
        $env:PGCONNECT_TIMEOUT = "10"
        $psqlBase = @("-h", $dbHost, "-p", $dbPort, "-U", "postgres", "-w", "-v", "ON_ERROR_STOP=1")

        & $psql @psqlBase -d postgres -tAc "SELECT 1" | Out-Null
        Assert-LastExit "Could not connect to PostgreSQL as user 'postgres' on ${dbHost}:${dbPort}. Check that PostgreSQL is running and the admin password is correct."

        $roleSql = @"
DO `$`$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = $userLiteral) THEN
        ALTER USER $userIdentifier WITH PASSWORD $passwordLiteral;
    ELSE
        CREATE USER $userIdentifier WITH PASSWORD $passwordLiteral;
    END IF;
END
`$`$;
"@
        & $psql @psqlBase -d postgres -c $roleSql | Out-Null
        Assert-LastExit "Failed to create/update the PostgreSQL user '$dbUser'."

        $dbExists = & $psql @psqlBase -d postgres -tAc `
            "SELECT 1 FROM pg_database WHERE datname = $((ConvertTo-SqlLiteral $dbName))"
        Assert-LastExit "Failed to check whether database '$dbName' exists."
        if (-not $dbExists) {
            & $psql @psqlBase -d postgres -c `
                "CREATE DATABASE $dbIdentifier OWNER $userIdentifier" | Out-Null
            Assert-LastExit "Failed to create database '$dbName'."
        }

        & $psql @psqlBase -d postgres -c `
            "ALTER DATABASE $dbIdentifier OWNER TO $userIdentifier" | Out-Null
        Assert-LastExit "Failed to set the owner of database '$dbName'."
        & $psql @psqlBase -d $dbName -c `
            "GRANT ALL ON SCHEMA public TO $userIdentifier" | Out-Null
        Assert-LastExit "Failed to grant schema permissions in database '$dbName'."
    }
    finally {
        Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
        Remove-Item Env:PGCONNECT_TIMEOUT -ErrorAction SilentlyContinue
        $plainPassword = $null
    }
    Write-Host "PostgreSQL user and database are ready"
}

# --- Migrations -------------------------------------------------------------
Write-Step "Running migrations"
& $venvPython manage.py migrate
Assert-LastExit "Migrations failed. Check the error above, fix it, and run setup again."

Write-Host ""
Write-Host "Setup complete." -ForegroundColor Green
Write-Host "Start the server with:"
Write-Host "    .\venv\Scripts\python.exe manage.py runserver"
Write-Host "Then open http://127.0.0.1:8000/"

if ($RunServer) {
    Write-Step "Starting development server (Ctrl+C to stop)"
    & $venvPython manage.py runserver
}
