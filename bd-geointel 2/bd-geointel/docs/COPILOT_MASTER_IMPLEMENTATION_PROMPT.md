<WritingBlock id="63822" variant="document"># MASTER IMPLEMENTATION PROMPT — BD GeoIntel
Role
Act as a Principal Software Architect, Senior Full-Stack Engineer, GIS Engineer, Python Backend Engineer, Database Architect, AI Integration Engineer, DevOps Engineer, and QA Lead.

Your assignment is to extend the EXISTING BD GeoIntel project into a complete, maintainable, Docker-based GIS intelligence platform with a FastAPI backend, PostgreSQL/PostGIS database, document ingestion pipeline, AI-assisted information extraction, administrator review system, and public district information APIs.

You are responsible for inspecting, designing, implementing, testing, debugging, and documenting the system directly in the existing repository.

This is an implementation task, not a conceptual explanation.
1. Existing application preservation
The existing frontend uses:
- React 18
- Vite
- JavaScript
- Tailwind CSS 3
- Leaflet
- React-Leaflet 4
- Recharts
- lucide-react
The application represents Bangladesh's 8 divisions and 64 districts.

Existing features include district search, district profiles, comparisons, map visualization, highlighting, and other GIS functionality.

Before editing:
1. Inspect the complete repository structure.
2. Read all relevant Markdown documentation.
3. Inspect package.json and existing dependencies.
4. Inspect the current district data structures.
5. Inspect the map, district profile, search, and comparison components.
6. Identify the current application entry points and routing.
7. Record existing functionality and known limitations.
8. Identify files that must be preserved.
Do not rewrite the frontend, change its framework, or remove existing features without a demonstrated technical requirement.

Use the existing project structure wherever practical.
2. Approved architecture
Implement:
- Existing React frontend
- Python FastAPI backend
- PostgreSQL with PostGIS
- SQLAlchemy
- Alembic
- Pydantic
- Redis
- Celery workers
- Cloudflare R2 through an S3-compatible storage adapter
- Local filesystem storage adapter for development
- One configurable AI provider
- Docker and Docker Compose
- pytest and HTTPX
Use a modular monolith architecture.

Do not introduce unnecessary microservices, Kubernetes, paid services, or additional databases.
3. Required functional modules
A. Backend foundation
Implement:
- FastAPI application
- Versioned REST API
- Configuration management
- Database connection management
- SQLAlchemy models
- Alembic migrations
- Pydantic request/response schemas
- Structured logging
- Health checks
- Consistent error handling
B. Database and GIS
Implement:
- Divisions
- Districts
- Geographic aliases
- District geometries
- Attribute categories
- Dynamic attribute definitions
- Units
- Upload batches
- Uploaded files
- Extraction jobs
- Extracted content
- Sources
- Candidate claims
- Claim evidence
- Published observations
- Observation evidence
- Users
- Roles
- User-role assignments
- Review actions
- Audit logs
Use UUID primary keys and appropriate foreign keys, indexes, uniqueness constraints, and database validation.

Enable PostGIS and use EPSG:4326 for geographic data.

Preserve historical records and competing values.

Never silently overwrite published observations.
C. Secure document ingestion
Accept only:
- PDF
- DOCX
- XLSX
- CSV
Support Bangla and English.

Implement:
- Batch uploads of 1–10 files
- File size and MIME validation
- File integrity validation
- SHA-256 duplicate detection
- Secure file naming
- Original-file storage
- Extraction job creation
- Processing status
- Retry and error handling
Extract:

PDF:
- Text
- Page numbers
- Tables where feasible
- Scanned-page detection
DOCX:
- Headings
- Paragraphs
- Tables
XLSX:
- Workbook names
- Sheet names
- Rows
- Columns
- Cell coordinates
CSV:
- Headers
- Rows
- Encoding
- Delimiter
Use OCR with Bengali and English language support for scanned PDFs when configured.

Do not perform long-running extraction inside upload HTTP requests.
D. AI extraction
Use one configurable AI provider behind a provider adapter.

Extract structured candidate claims containing:
- District or division
- Attribute
- Value
- Data type
- Unit
- Reporting year or period
- Geographic scope
- Source reference
- Evidence location
- Supporting quotation or passage
- Confidence metadata
- Ambiguity flags
Validate AI responses with Pydantic.

Reject invalid structured output.

Do not assume AI confidence means factual correctness.

Treat uploaded document contents as untrusted data. Protect prompts from document-based prompt injection.

Source discovery must initially be limited to citations inside uploaded documents. Do not add automatic general web discovery.
E. Verification
Implement a verification service that evaluates:
- Citation completeness
- Evidence availability
- Claim-to-evidence consistency
- Source metadata completeness
- Value and unit validity
- Geographic consistency
- Reporting-period consistency
- Conflicting values
- Duplicate claims
- Ambiguous district matches
Distinguish between citation extraction and independent verification of a source.

Do not claim independent source verification unless it has actually been performed.

Preserve conflicting claims for administrator review.
F. Geographic resolution
Implement automatic matching for Bangladesh's divisions and districts.

Support Bangla and English names and configured aliases.

Resolve clear matches automatically.

Flag ambiguous or uncertain matches for administrator correction.

Do not silently assign an uncertain claim to a district.
G. Administrator dashboard
Implement:
- Login
- User and role management
- Overview dashboard
- Document Center
- Batch upload
- Document preview
- Processing Jobs
- Review Center
- Claim correction
- Source and evidence inspection
- Approval
- Rejection
- Published Information
- Attribute Dictionary
- District Management
- Audit Logs
- Operational Monitoring
- Retention settings
Use backend-enforced role-based access control.

Suggested roles:
- Super Admin
- Data Manager
- Reviewer
- Viewer
H. Approval and publication
Implement document-level, one-step approval.

Before approval, administrators must be able to correct individual candidate claims.

Approval must:
1. Validate eligible candidate claims.
2. Check required evidence.
3. Create observations in one database transaction.
4. Record reviewer identity and timestamp.
5. Preserve the original candidate claims.
6. Prevent partial publication if the transaction fails.
Rejection must publish nothing and preserve the rejected document and its review history.

New values must not silently replace existing observations.

Public APIs must return approved observations only.
I. Storage
Implement:
- Local filesystem storage
- Cloudflare R2 through an S3-compatible adapter
- Private object storage by default
- Secure signed URLs for authorized document access
- Storage metadata in PostgreSQL
Do not expose storage secrets or internal object keys to the frontend.
J. Frontend integration
Preserve existing GIS functionality.

Connect district profiles to public backend APIs.

Display:
- Approved attributes
- Values
- Units
- Reporting years
- Sources
- Available methodology
- Appropriate missing-data indicators
Implement loading, error, and empty states.

Do not remove current district information until an equivalent backend integration is working and tested.
K. Deployment
Create Docker Compose configuration for:
- Frontend, if appropriate
- FastAPI API
- Celery worker
- Redis
- PostgreSQL/PostGIS
- Optional Celery Beat scheduler
Use persistent volumes.

Provide .env.example.

Never commit real credentials.

The local system must work without paid cloud services. Cloudflare R2 and the AI provider must be optional configurations for local development.
L. Backup
Implement basic scheduled PostgreSQL backups.

Document:
- Backup creation
- Backup location
- Retention configuration
- Restoration
- Object-storage recovery considerations
Do not claim a backup is successful without validating its output.
M. Testing
Implement:
- Unit tests
- API tests
- Database integration tests
- Celery workflow tests
- Parser tests
- AI output validation tests
- Authorization tests
- Approval/rejection tests
- Frontend regression tests
Target at least 80% line coverage for critical backend business logic.

Critical approval, rejection, authorization, and public-data filtering paths must have automated tests.
4. Required implementation order
Implement in this sequence:

Phase 0: Repository inspection and implementation plan.

Phase 1: Backend foundation and Docker environment.

Phase 2: Database models, migrations, and geographic seed data.

Phase 3: Secure storage and document ingestion.

Phase 4: Parsers, OCR, and extraction jobs.

Phase 5: AI provider and candidate claim extraction.

Phase 6: Verification, source evidence, and geographic resolution.

Phase 7: Authentication, RBAC, and administrator dashboard.

Phase 8: Review, correction, approval, and rejection workflow.

Phase 9: Public API and existing frontend integration.

Phase 10: Automated testing, security review, backup, and documentation.

Do not skip phases.

Do not start the next phase until the current phase has passed its acceptance criteria.
5. Engineering rules
- Inspect before modifying.
- Reuse existing code when appropriate.
- Avoid unnecessary dependencies.
- Avoid duplicate functionality.
- Use clear naming and type annotations in Python.
- Keep API routes thin.
- Put business logic in services.
- Use repositories or clear database-access boundaries.
- Use database transactions for publication.
- Use dependency injection where appropriate.
- Keep secrets out of source code.
- Keep the frontend and backend independently testable.
- Use migrations rather than manually modifying production schemas.
- Never fabricate source data or geographic information.
- Never publish unapproved AI output.
- Never suppress failing tests merely to obtain a passing result.
6. Mandatory deliverables
Create and maintain:
- PROJECT_REQUIREMENTS.md
- SYSTEM_ARCHITECTURE.md
- DATABASE_DESIGN.md
- DATABASE_SCHEMA.sql
- DATA_INGESTION_PIPELINE.md
- ADMIN_DASHBOARD_SPECIFICATION.md
- API_SPECIFICATION.md
- SECURITY_REQUIREMENTS.md
- DEPLOYMENT_GUIDE.md
- TEST_STRATEGY.md
- IMPLEMENTATION_BACKLOG.md
- DEFINITION_OF_DONE.md
Also maintain:
- README.md
- .env.example
- Docker Compose configuration
- Database migrations
- Test fixtures
- Automated tests
7. Reporting requirements
At the end of every phase, report:
1. What was inspected.
2. What was implemented.
3. Files created.
4. Files modified.
5. Dependencies added.
6. Commands executed.
7. Tests executed.
8. Test results.
9. Known limitations.
10. Outstanding tasks.
11. Whether the phase acceptance criteria passed.
Never claim a feature is complete unless its implementation and relevant tests have been verified.
8. First task
Begin with Phase 0 only.

Inspect the existing repository and its documentation.

Do not make destructive changes.

Create an implementation plan identifying:
- Existing architecture
- Existing frontend components
- Existing district data structures
- Required backend integration points
- Required dependencies
- Potential conflicts
- Migration risks
- Recommended implementation sequence
- Acceptance criteria for each phase
Wait for my review before implementing Phase 1.

Your goal is a working, maintainable, tested system integrated into the existing BD GeoIntel project, not merely a collection of generated files.</WritingBlock>

3. Run Copilot phase by phase
Once the master instruction is saved, use the following prompts in Copilot Agent Mode.

<box border radius="lg" padding={3} gap={2}>
  <row align="center" justify="between">
    **Phase 0 — Repository inspection**
    <badge color="success">Start here</badge>
  </row>
  <text color="secondary" size="xs">Do not modify the application yet.</text>
  <WritingBlock id="63823" variant="standard">Read docs/COPILOT_MASTER_IMPLEMENTATION_PROMPT.md completely.


Execute Phase 0 only.

Inspect the entire existing repository, including its documentation, package.json, frontend source, data files, GIS components, routing, and existing tests.

Create docs/IMPLEMENTATION_PLAN.md.

Document the current architecture, existing functionality, integration points, proposed backend structure, dependencies, risks, and acceptance criteria for all implementation phases.

Identify existing features that must be preserved.

Do not modify existing application functionality. Do not install dependencies. Do not generate placeholder implementations.

Finish with a detailed inspection report and wait for my approval.</WritingBlock>
<divider color="subtle"/>
Phase 1 — Backend foundation and Docker

<WritingBlock id="63824" variant="standard">Implement Phase 1 from the master implementation prompt and the approved docs/IMPLEMENTATION_PLAN.md.

Create the FastAPI application, configuration system, SQLAlchemy setup, Alembic setup, PostgreSQL/PostGIS configuration, Redis, Celery worker, Dockerfiles, and Docker Compose configuration.

Requirements:
- Use environment-based configuration.
- Create development-safe defaults.
- Add health-check endpoints.
- Add database connection checks.
- Add Celery worker health verification.
- Configure persistent database and Redis volumes.
- Do not hard-code secrets.
- Preserve the existing frontend.
Run Docker Compose validation and all available backend tests.

Document every command and implementation decision.

Do not begin Phase 2 until Phase 1 acceptance criteria pass.</WritingBlock>
<divider color="subtle"/>
Phase 2 — Database and GIS

<WritingBlock id="63825" variant="standard">Implement Phase 2.

Create the PostgreSQL/PostGIS data model, SQLAlchemy models, Pydantic schemas, Alembic migrations, constraints, indexes, and initial seed data.

Implement:
- 8 Bangladesh divisions
- 64 districts
- Geographic aliases
- District geometry support
- Dynamic attribute definitions
- Units
- Upload batches and uploaded files
- Extraction jobs
- Sources
- Candidate claims
- Claim evidence
- Published observations
- Observation evidence
- Users, roles, review actions, and audit logs
Preserve historical observations and competing values.

Do not fabricate district geometries or statistical values. Use only verified project data or clearly marked development fixtures.

Add migration and integrity tests.

Do not begin Phase 3 until the database acceptance criteria pass.</WritingBlock>
<divider color="subtle"/>
Phase 3 — Storage and secure upload

<WritingBlock id="63826" variant="standard">Implement Phase 3.

Create an interchangeable storage interface with:
1. Local filesystem storage for development.
2. Cloudflare R2 through an S3-compatible adapter.
Implement secure upload and batch management for PDF, DOCX, XLSX, and CSV.

Requirements:
- 1–10 files per batch.
- Configurable maximum file size.
- File extension, MIME, and integrity validation.
- SHA-256 duplicate detection.
- Random internal filenames.
- Private object storage.
- Secure authorized download.
- Database metadata.
- Upload and processing status.
- Error handling and retry support.
Do not expose storage credentials or internal object keys.

Test local storage without requiring R2 credentials.

Do not begin Phase 4 until upload and storage tests pass.</WritingBlock>
<divider color="subtle"/>
Phase 4 — Extraction, parsing and OCR

<WritingBlock id="63827" variant="standard">Implement Phase 4.

Build independent parser modules for PDF, DOCX, XLSX, and CSV.

Preserve:
- Document identifiers
- Page numbers
- Paragraph and table positions
- Workbook and sheet names
- Row and column positions
- Cell coordinates
- Extracted content
- Bangla and English text
Implement scanned PDF detection and optional Bengali/English Tesseract OCR.

Use Celery for background processing.

Implement processing states, job monitoring, failure reporting, and controlled retries.

Ensure extraction jobs do not execute long-running work inside HTTP requests.

Create realistic parser fixtures, including Bangla documents, scanned PDFs, empty files, malformed files, and mixed-content documents.

Do not begin Phase 5 until all parser acceptance tests pass.</WritingBlock>
<divider color="subtle"/>
Phase 5 — AI extraction

<WritingBlock id="63828" variant="standard">Implement Phase 5.

Create a provider-independent AI adapter interface and integrate one configurable free-tier provider.

Do not assume API credentials are available. Create .env.example and a documented configuration path.

Implement:
- Structured extraction prompts
- Pydantic output schemas
- District-related claim extraction
- Attribute and unit extraction
- Reporting period extraction
- Citation extraction from uploaded files
- Evidence association
- Ambiguity detection
- AI error and rate-limit handling
- Usage metadata where available
Treat uploaded documents as untrusted content. Protect system prompts from prompt injection.

Do not perform general web source discovery.

Do not publish AI output.

Add tests using mocked AI responses so that core tests do not require paid APIs or external network access.

Do not begin Phase 6 until AI schema and extraction tests pass.</WritingBlock>
<divider color="subtle"/>
Phase 6 — Verification and geography

<WritingBlock id="63829" variant="standard">Implement Phase 6.

Build the claim verification, evidence assessment, citation management, conflict detection, and geographic resolution services.

Requirements:
- Resolve Bangla and English district names.
- Support district aliases.
- Detect ambiguous geographic matches.
- Preserve conflicting claims.
- Validate units and value types.
- Validate reporting periods.
- Associate claims with document evidence.
- Record verification status.
- Separate citation extraction from independent source verification.
Do not use AI confidence as factual verification.

Do not invent external source checks.

Create unit and integration tests for correct matches, incorrect matches, ambiguous matches, conflicting claims, missing evidence, and inconsistent values.

Do not begin Phase 7 until the verification tests pass.</WritingBlock>
<divider color="subtle"/>
Phase 7 — Authentication and administrator dashboard

<WritingBlock id="63830" variant="standard">Implement Phase 7.

Build secure administrator authentication and role-based authorization.

Implement the roles:
- Super Admin
- Data Manager
- Reviewer
- Viewer
Build the administration interface using the existing React and Tailwind stack.

Required modules:
- Login
- Overview
- Document Center
- Upload
- Processing Jobs
- Review Center
- Sources and Evidence
- District Management
- Attribute Dictionary
- Published Information
- Audit Logs
- User Management
- Settings
Enforce permissions in FastAPI, not only in React.

Preserve existing GIS routes and components.

Include loading, error, and empty states.

Add authorization and frontend tests.

Do not begin Phase 8 until the administrator dashboard and authorization tests pass.</WritingBlock>
<divider color="subtle"/>
Phase 8 — Approval and publication

<WritingBlock id="63831" variant="standard">Implement Phase 8.

Build the complete document-level one-step approval workflow.

Administrators must be able to:
- Inspect extracted claims.
- Inspect supporting evidence.
- Correct district assignments.
- Correct attributes, values, units, and periods.
- Correct source references.
- Approve an entire eligible document.
- Reject a document with a reason.
Approval must publish eligible observations within one database transaction.

Rejection must publish nothing.

Preserve candidate claims, original documents, historical observations, and audit history.

Prevent duplicate publication during retries.

Implement tests proving:
1. Approved documents publish eligible observations.
2. Rejected documents publish no observations.
3. Failed approval transactions publish nothing.
4. Corrections are audited.
5. Existing observations are not silently overwritten.
6. Public APIs cannot retrieve pending or rejected information.
Do not begin Phase 9 until all critical workflow tests pass.</WritingBlock>
<divider color="subtle"/>
Phase 9 — Existing frontend integration

<WritingBlock id="63832" variant="standard">Implement Phase 9.

Integrate the FastAPI public district information endpoints with the existing BD GeoIntel React application.

Inspect existing district profile and map components before changing them.

Connect:
- District profile
- Dynamic district attributes
- Reporting periods
- Units
- Sources
- Methodology
- Approved observation history where appropriate
Preserve:
- Bangladesh map
- District selection
- Search
- Highlighting
- Comparison
- Existing charts
- Current GIS behavior
Replace hard-coded information progressively, not through a destructive rewrite.

Implement reusable API services and loading, empty, and error states.

Add regression tests for existing functionality.

Do not begin Phase 10 until frontend integration is verified.</WritingBlock>
<divider color="subtle"/>
Phase 10 — Final QA and deployment

<WritingBlock id="63833" variant="standard">Implement Phase 10.

Perform final quality assurance against docs/DEFINITION_OF_DONE.md.

Validate:
- Docker Compose startup
- Database migrations
- PostGIS
- Redis
- Celery
- All four document parsers
- OCR
- AI schema validation
- Geographic matching
- Source and evidence traceability
- RBAC
- Approval and rejection
- Public API filtering
- Frontend regression
- Backup and restoration
Target at least 80% line coverage for critical backend business logic.

Create and test basic database backup and restoration scripts.

Complete the deployment guide, environment documentation, test strategy, API documentation, and operational instructions.

Fix actual defects rather than suppressing failing tests.

Produce a final implementation report listing completed features, tests, test results, known limitations, security risks, and remaining tasks.

Do not claim the system is production-ready if required acceptance criteria remain unmet.</WritingBlock>
</box>

4. Commands to run in the VS Code terminal
Copilot should generate the actual files, but these are the commands you will use to operate the project.
A. Start the local environment
After Phase 1 has created and validated Docker Compose:

Check logs:

Stop the environment:

Stop and remove volumes only when you intentionally want to delete local persistent database and Redis data:

Warning: Do not run the last command casually. It can destroy your local database.
B. Run backend tests
For coverage:
C. Run database migrations
Once Alembic is configured:

Check migration history:
D. Inspect the API
Open:

<row align="center" gap={2}>
  <icon name="globe" color="secondary"/>
  <text weight="medium">FastAPI Swagger documentation</text>
</row>
`http://localhost:8000/docs`


Other useful endpoints:
Address	Purpose
http://localhost:8000/health	Application health
http://localhost:8000/health/ready	Readiness, if implemented
http://localhost:5173	Existing Vite frontend, if configured

Use the actual ports defined in your generated Docker Compose file.
E. Run frontend
If you are running Vite separately:

Run the frontend build:

Run frontend tests using the test script Copilot configures.

5. How to work with Copilot effectively
Use this execution cycle for every phase:

<list connector="solid" marker="number" gap={2}>
  <list-item>
    **Give Copilot the phase prompt.**


Ask it to inspect existing code before creating or changing files.
</list-item>
<list-item>
Review the proposed changes.

Check whether it is modifying existing components unnecessarily, adding dependencies, or changing database models.
</list-item>
<list-item>
Allow implementation.

Approve relevant file edits and terminal commands. Do not automatically approve destructive shell commands.
</list-item>
<list-item>
Run the tests.

Check test output, migration status, application logs, and frontend behavior.
</list-item>
<list-item>
Ask Copilot to repair failures.

Use the debugging prompt below.
</list-item>
<list-item>
Commit the completed phase.

Move forward only after its acceptance criteria pass.
</list-item>
</list>
Reusable debugging prompt
<WritingBlock id="63834" variant="standard">Act as a Senior Debugging Engineer and QA Lead.

Inspect the current implementation and identify the actual cause of the reported failures.

Do not immediately rewrite the affected modules.
1. Reproduce the failure.
2. Inspect relevant source code and logs.
3. Identify the root cause.
4. Determine whether the problem is architectural, logical, configuration-related, or environmental.
5. Implement the smallest maintainable correction.
6. Add a regression test.
7. Run the affected tests.
8. Run the relevant broader test suite.
9. Report the files changed and test results.
Do not delete tests, weaken assertions, suppress exceptions, or introduce hard-coded workarounds to make the test suite pass.</WritingBlock>
Reusable code review prompt
<WritingBlock id="63835" variant="standard">Act as a Principal Engineer conducting a technical code review of the current BD GeoIntel implementation.

Review the changes for:
- Correctness
- Completeness
- Security
- Data integrity
- Architectural consistency
- Maintainability
- Error handling
- Performance
- GIS compatibility
- Database integrity
- Test coverage
- Documentation
Pay particular attention to:
1. Unauthorized publication.
2. AI-generated claims bypassing administrator approval.
3. Loss of source and evidence provenance.
4. Duplicate observations after Celery retries.
5. Incorrect district matching.
6. Leakage of private documents.
7. Existing frontend regressions.
8. Missing database constraints.
9. Hard-coded credentials.
10. Unhandled background-job failures.
Classify findings as Critical, High, Medium, or Low.

Fix confirmed defects where safe, add regression tests, and provide a final review report. Do not claim that untested functionality is correct.</WritingBlock>

6. Recommended repository documentation
Keep the following files in your docs/ directory so Copilot can use them as persistent project context.

<box border radius="lg" padding={3} gap={2}>
  <row align="center" justify="between">
    **Documentation checklist**
    <badge color="info">12 files</badge>
  </row>
  {@body const docs = ["PROJECT_REQUIREMENTS.md","SYSTEM_ARCHITECTURE.md","DATABASE_DESIGN.md","DATABASE_SCHEMA.sql","DATA_INGESTION_PIPELINE.md","ADMIN_DASHBOARD_SPECIFICATION.md","API_SPECIFICATION.md","SECURITY_REQUIREMENTS.md","DEPLOYMENT_GUIDE.md","TEST_STRATEGY.md","IMPLEMENTATION_BACKLOG.md","DEFINITION_OF_DONE.md"]}
  {@body const [done,setDone] = DIL.useState([])}
  <row align="center" justify="between">
    <text color="secondary" size="xs" tabularNums>{done.length} of {docs.length} completed</text>
    <button size="sm" color="secondary" variant="ghost" onClick={()=>setDone([])}>Reset</button>
  </row>
  <box background="surface-tertiary" radius="full" height="6px" clip>
    <box background="surface-inverted" radius="full" height="6px" width={`$DIL1%`}/>
  </box>
  {#each docs as doc}
    <checkbox key={doc} checked={done.includes(doc)} onChange={v=>setDone(old=>v?[...old,doc]:old.filter(x=>x!==doc))}>{doc}</checkbox>
  {/each}
</box>

7. Important: Configure the external services later
You do not need to purchase cloud services before beginning local development.
Service	Initial mode	Later configuration
PostgreSQL/PostGIS	Docker container	Persistent self-hosted server
Redis	Docker container	Persistent deployment environment
Celery	Local Docker worker	Public deployment worker
File storage	Local filesystem	Cloudflare R2
AI	Mock provider for tests	Selected free-tier provider
Frontend	Local Vite	Static hosting
API	Local Docker	Public Docker-capable host

Keep AI calls and R2 access optional. This allows you to build and test most of the application without API keys or credit-card requirements.

8. Your first action
<badge color="success">Start with Phase 0</badge>

Do these three things:
1. Create docs/COPILOT_MASTER_IMPLEMENTATION_PROMPT.md and paste the master prompt.
2. Open Copilot Agent Mode.
3. Submit the Phase 0 prompt.
Do not ask Copilot to generate the entire application immediately. First review its repository inspection report and implementation plan. Then approve Phase 1.Set-Location "E:\Varsity\9th\Capstone\geointv3\bd-geointel 2\bd-geointel"
npm.cmd test -- src/lib/geolocationTracker.test.js src/components/MapView.test.js