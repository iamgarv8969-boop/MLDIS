# MLDIS Java Backend (migration starter)

Java 21 / Spring Boot 3 / Spring Security / Spring Data JPA / MySQL. Designed to retain the existing React frontend's `/api/auth/*` and `/api/state` integration.

## Requirements
- Java 21+
- Maven 3.9+
- MySQL 8+

## Database
```sql
CREATE DATABASE mldis CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'mldis_user'@'localhost' IDENTIFIED BY 'choose-a-strong-password';
GRANT ALL PRIVILEGES ON mldis.* TO 'mldis_user'@'localhost';
FLUSH PRIVILEGES;
```

## Configure
Copy `.env.example` to `.env` and set values. Spring Boot does not automatically load `.env`; export variables in your shell or use your IDE/Render environment settings. Generate JWT_SECRET with `openssl rand -hex 32`.

## Run
```bash
mvn spring-boot:run
```
API health: http://localhost:8787/api/health

## Frontend
Keep the React app and point its `/api` proxy or production API base URL to this service.

## Migration status / important limitations
This is the first Java migration foundation, not yet a feature-complete replacement for the Express backend. It includes bootstrap Admin creation, BCrypt password verification, JWT authentication, `/api/auth/login`, `/api/auth/me`, `/api/auth/logout`, `/api/auth/change-password`, and MySQL-backed `/api/state` snapshot persistence with a version header.
The current React app also calls numerous `/api/v1/*` resource endpoints. Those CRUD endpoints, the full Express role/field-level policy matrix, session revocation, audit logging, and all relational table-specific business workflows still need to be ported and integration-tested before replacing the existing backend in production or for a graded live demo. Do not use real patient data; this is an academic demo migration.
