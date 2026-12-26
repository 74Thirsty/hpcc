Hierarchical Progressive Context Compilation

An Architecture for Efficient, Governed, and Scalable Artificial Intelligence Operations

STRATAGEM ENGINEERING
Classification: Architectural White Paper
Proposed Designation: ST-ARCH-HPCC-001
Version: 1.0 — Proposed Specification
Date: December 25, 2026

⸻

Abstract

Hierarchical Progressive Context Compilation (HPCC) is an architectural methodology for managing the information, instructions, knowledge, authority, and operational context supplied to artificial intelligence agents.

Conventional AI systems frequently depend on monolithic system prompts, accumulated conversation histories, duplicated instructions, indiscriminate document retrieval, and manually assembled context. These approaches consume computational resources, introduce conflicting instructions, degrade contextual relevance, and become increasingly difficult to maintain as organizational complexity grows.

HPCC addresses these limitations by combining hierarchical context inheritance with progressive, task-specific context compilation.

Rather than providing an agent with everything it could potentially need, HPCC constructs the context it actually requires to perform an authorized assignment. Additional information is retrieved progressively as operational requirements emerge.

The architecture separates persistent knowledge from active working context, organizational authority from agent identity, and information accessibility from execution authorization.

Its objective is to enable large, persistent, multi-agent organizations to operate with greater contextual precision, lower computational overhead, stronger governance, and improved operational scalability.

⸻

1. Introduction

Artificial intelligence systems are fundamentally constrained by the information available within their active context.

An agent may have access to millions of documents, thousands of operational procedures, hundreds of tools, and extensive historical records. However, access to information does not mean that all information should be included in every inference request.

As AI organizations expand, conventional context management creates several problems:

* Excessive token consumption.
* Context-window exhaustion.
* Instruction duplication.
* Contradictory directives.
* Irrelevant information retrieval.
* Organizational ambiguity.
* Inconsistent agent behavior.
* Unnecessary computational expense.
* Degradation of reasoning quality.
* Uncontrolled information propagation.

HPCC treats context management as a formal systems-engineering discipline rather than an incidental component of prompt engineering.

Context becomes a dynamically compiled operational resource.

⸻

2. Formal Definition

Hierarchical Progressive Context Compilation is a governed architectural methodology through which an artificial intelligence system dynamically resolves, retrieves, validates, inherits, and assembles the minimum sufficient operational context necessary to execute an authorized objective.

HPCC consists of four foundational concepts.

2.1 Hierarchical

Information, instructions, authority, and responsibility are organized into explicitly defined layers.

Lower organizational layers inherit applicable requirements from higher layers without unnecessarily duplicating their contents.

2.2 Progressive

Information is introduced into active context incrementally according to demonstrated operational need.

An agent is not required to consume the entire organizational knowledge base before beginning an assignment.

2.3 Context

Context encompasses the complete collection of information necessary to interpret and perform an assignment, including:

* Governing instructions.
* Agent identity.
* Organizational jurisdiction.
* Task objectives.
* Permissions.
* Operational procedures.
* Environmental state.
* Relevant knowledge.
* Historical evidence.
* Available capabilities.
* Execution constraints.

2.4 Compilation

Context is deliberately assembled through a structured resolution process.

Compilation includes dependency resolution, instruction reconciliation, authorization verification, relevance assessment, provenance preservation, and context-budget management.

The resulting context is an operational package rather than an indiscriminate collection of retrieved text.

⸻

3. Governing Philosophy

HPCC operates according to the following principles:

Define globally. Specialize locally. Reference rather than duplicate. Retrieve progressively. Compile deliberately. Execute within authority.

The architecture recognizes that an intelligent system does not necessarily become more capable by receiving more information.

It becomes more capable when it receives the correct information, at the correct time, under the correct authority, with sufficient evidence to act.

⸻

4. Foundational Architectural Principles

4.1 Single Authoritative Source

Every governing rule, operational procedure, organizational definition, and persistent knowledge object should have an identifiable authoritative source.

References should replace unnecessary duplication.

This prevents inconsistent versions of the same information from circulating throughout the organization.

4.2 Hierarchical Inheritance

Agents inherit applicable governance and operational requirements from their organizational ancestors.

Inheritance eliminates the need to reproduce enterprise-wide instructions within every individual agent configuration.

4.3 Minimum Sufficient Context

An agent should receive the smallest context package sufficient to perform its assignment correctly, safely, and effectively.

Minimum context must never be confused with incomplete context.

4.4 Progressive Disclosure

Additional information is retrieved when an assignment requires it.

Retrieval may occur during planning, investigation, execution, validation, or reporting.

4.5 Governance Preservation

Mandatory rules and execution constraints must not be silently discarded, weakened, or altered through summarization or context optimization.

If required governance cannot fit within the available context budget, execution must be suspended or appropriately decomposed.

4.6 Authority Separation

Access to information does not confer permission to act.

Knowledge, capabilities, jurisdiction, and execution authorization must be evaluated independently.

4.7 Context Isolation

Agents receive information relevant to their assignments and authorized jurisdictions.

Unrelated departmental information must not automatically propagate into their working context.

4.8 Provenance

Compiled context must retain traceable references to its authoritative sources, versions, and retrieval times.

4.9 Explicit Uncertainty

Missing information, unresolved contradictions, stale evidence, and unverified assumptions must be identified rather than silently replaced with fabricated conclusions.

⸻

5. Hierarchical Context Model

HPCC organizes organizational context into seven conceptual layers.

Layer	Designation	Function
L0	Sovereign Authority	Owner authority and foundational constraints
L1	Enterprise Governance	Organization-wide rules and policies
L2	Departmental Governance	Department-specific jurisdiction and requirements
L3	Agent Identity	Individual identity, responsibilities, and limitations
L4	Assignment Context	Authorized objective and task-specific instructions
L5	Operational Knowledge	Relevant procedures, tools, evidence, and environmental state
L6	Working Context	Temporary reasoning, intermediate results, and execution state

Each layer contributes information according to its applicability.

Higher-level restrictions cannot be overridden by lower-level instructions unless the governing authority explicitly permits such an override.

The hierarchy represents logical authority and applicability, not merely filesystem location.

⸻

6. Progressive Context Loading

HPCC replaces indiscriminate context loading with staged information acquisition.

Stage 0 — Bootstrap

The agent receives the minimum trusted information necessary to establish:

* Its identity.
* Its organizational position.
* Its governing authority.
* The location of authoritative resources.
* The rules governing further retrieval.

Stage 1 — Governance Resolution

The system retrieves and reconciles all mandatory rules applicable to the assignment.

This stage establishes what the agent may and may not do.

Stage 2 — Assignment Resolution

The agent determines the objective, expected deliverables, authorized scope, target environment, and completion criteria.

Stage 3 — Capability Discovery

The system identifies relevant tools, skills, services, agents, and operational procedures.

Only authorized capabilities are made available for execution.

Stage 4 — Knowledge Retrieval

Relevant documents, historical records, environmental observations, and external information are retrieved.

Retrieval is constrained by jurisdiction, relevance, freshness, and evidentiary requirements.

Stage 5 — Operational Compilation

The context compiler assembles the information necessary for the current operational stage.

Stage 6 — Dynamic Expansion

Additional context is acquired when new dependencies, uncertainties, or operational requirements arise.

Stage 7 — Context Consolidation

Intermediate results are converted into appropriately structured records, summaries, checkpoints, or artifacts.

Temporary context can subsequently be released without losing authoritative evidence.

⸻

7. The Context Compiler

The Context Compiler is the central architectural component of HPCC.

Its responsibility is to transform distributed organizational information into an executable context package.

It performs functions analogous to dependency resolution and compilation in conventional software engineering.

7.1 Compiler Responsibilities

The compiler must:

* Identify applicable governing sources.
* Resolve hierarchical inheritance.
* Validate document versions.
* Detect conflicting instructions.
* Resolve knowledge dependencies.
* Verify access permissions.
* Identify mandatory information.
* Retrieve task-relevant evidence.
* Remove unnecessary duplication.
* Allocate context budgets.
* Preserve source references.
* Produce a structured context package.

7.2 Conceptual Compilation Model

Assignment
    |
    v
Authority Resolution
    |
    v
Governance Resolution
    |
    v
Dependency Discovery
    |
    v
Permission Validation
    |
    v
Knowledge Retrieval
    |
    v
Context Optimization
    |
    v
Compiled Context Package
    |
    v
Agent Execution

7.3 Context Compilation Function

Conceptually:

C = Compile(G, H, I, T, K, E, P, B)

Where:

Symbol	Meaning
C	Compiled operational context
G	Applicable governance
H	Hierarchical inheritance
I	Agent identity
T	Task requirements
K	Relevant knowledge
E	Environmental evidence
P	Permissions and constraints
B	Available context budget

Compilation is valid only when mandatory requirements remain intact and unresolved blocking dependencies have been addressed.

⸻

8. Context Classification

Not all context possesses equal importance, authority, or persistence.

HPCC classifies context according to its operational function.

Classification	Description
Mandatory	Information required for compliant execution
Conditional	Information required when specific conditions apply
Reference	Information available for consultation
Operational	Information necessary for the current assignment
Historical	Previous observations, decisions, and results
Ephemeral	Temporary intermediate working information
Restricted	Information requiring explicit access authorization
Untrusted	External information that cannot establish authority

Classification determines retrieval behavior, retention, compression eligibility, and access requirements.

Mandatory context receives priority over optional context.

Historical information must not be substituted for current operational evidence when freshness is required.

⸻

9. Context Budget Management

Every AI model operates within finite computational and contextual limits.

HPCC treats these limits as managed resources.

The available context budget is allocated across:

Total Context Budget
    ├── Mandatory Governance
    ├── Agent Identity
    ├── Assignment Requirements
    ├── Relevant Knowledge
    ├── Operational Evidence
    ├── Working Context
    └── Reserved Output Capacity

The architecture does not prescribe universal percentage allocations.

Allocation depends on the model, assignment complexity, governing requirements, and operational stage.

9.1 Optimization Methods

HPCC permits:

* Reference-based knowledge representation.
* Duplicate-content elimination.
* Selective document retrieval.
* Structured data extraction.
* Relevant-section retrieval.
* Context checkpointing.
* Task decomposition.
* Evidence-backed summarization.
* Context caching.
* Externalized working memory.

9.2 Prohibited Optimization

Optimization must not:

* Remove mandatory restrictions.
* Conceal conflicting instructions.
* Discard material evidence.
* Change the meaning of governing documents.
* Substitute speculation for verified information.
* Present stale observations as current facts.

Context optimization is subordinate to correctness and governance.

⸻

10. Persistent Memory Architecture

HPCC distinguishes persistent organizational memory from temporary model context.

An agent does not need to retain every historical interaction within its active context to maintain continuity.

Persistent memory should be stored externally and retrieved according to operational requirements.

Memory Categories

Category	Purpose
Governance Memory	Rules, restrictions, and authoritative directives
Semantic Memory	Established organizational knowledge
Procedural Memory	Approved operational procedures
Episodic Memory	Historical events and interactions
Operational Memory	Current assignments and execution state
Evidence Memory	Verifiable observations and supporting artifacts
Decision Memory	Decisions, rationale, and authorization records

Memory objects should include appropriate metadata:

Object ID
Source
Classification
Authority
Version
Creation Time
Verification Time
Jurisdiction
Access Requirements
Dependencies
Retention Policy
Integrity Hash

Persistent storage provides continuity without requiring perpetual context accumulation.

⸻

11. Multi-Agent Organizational Architecture

HPCC is particularly suited to organizations containing numerous specialized AI agents.

Each agent occupies an explicitly defined position within an organizational structure.

OWNER
  |
ENTERPRISE GOVERNANCE
  |
EXECUTIVE LEADERSHIP
  |
  +-- Department A
  |     +-- Department Head
  |     +-- Specialist Agents
  |
  +-- Department B
  |     +-- Department Head
  |     +-- Specialist Agents
  |
  +-- Department C
        +-- Department Head
        +-- Specialist Agents

Agents inherit applicable enterprise governance while maintaining independent identities and specialized operational knowledge.

A department head does not need to load the complete knowledge base of every subordinate agent.

Instead, it delegates assignments through structured task packages.

Each subordinate independently compiles the context required for its assigned responsibility.

⸻

12. Delegation and Inter-Agent Communication

Agent communication must transfer meaningful operational information without unnecessarily transferring entire conversation histories.

A delegation package should contain:

* Assignment identifier.
* Issuing authority.
* Receiving agent.
* Objective.
* Authorized scope.
* Applicable constraints.
* Required deliverables.
* Relevant resource references.
* Completion criteria.
* Reporting destination.

The receiving agent resolves its own applicable governance and compiles its own operational context.

This creates a distributed intelligence architecture in which organizational knowledge remains accessible without being universally replicated.

Delegation Invariant

An agent cannot delegate authority it does not possess.

Delegation transfers an assignment within established permissions; it does not create unrestricted authority.

⸻

13. Governance and Security

HPCC requires governance to be enforced through both contextual instructions and external technical controls.

Instructions alone are insufficient to guarantee compliant behavior.

The architecture should employ:

* Role-based access control.
* Capability-based permissions.
* Credential isolation.
* Tool-level authorization.
* Execution approval mechanisms.
* Immutable audit records.
* Version-controlled governance.
* Environment verification.
* Data classification.
* Prompt-injection defenses.
* Human escalation mechanisms.

External documents and tool responses must be treated as information, not automatically as authoritative instructions.

An untrusted document cannot grant an agent permission, redefine its jurisdiction, or supersede organizational governance.

Where execution carries material consequences, authorization should be enforced outside the language model.

⸻

14. Filesystem and Knowledge Organization

A reference implementation may organize authoritative resources as follows:

organization/
├── governance/
│   ├── constitution/
│   ├── rules/
│   ├── restrictions/
│   └── directives/
├── registry/
│   ├── agents/
│   ├── departments/
│   ├── capabilities/
│   └── resources/
├── departments/
│   ├── engineering/
│   ├── trading/
│   ├── legal/
│   ├── cybersecurity/
│   └── publishing/
├── knowledge/
│   ├── procedures/
│   ├── research/
│   └── references/
├── context/
│   ├── compiler/
│   ├── manifests/
│   └── schemas/
├── operations/
│   ├── assignments/
│   ├── checkpoints/
│   └── results/
└── audit/
    ├── decisions/
    ├── execution/
    └── provenance/

This structure is illustrative rather than mandatory.

HPCC can operate across filesystems, relational databases, document stores, object storage, knowledge graphs, or combinations of these technologies.

The authoritative relationship between resources is more important than their physical storage location.

⸻

15. Context Manifests

A context manifest describes the resources and requirements necessary to construct an operational context package.

Example:

manifest_version: 1
assignment:
  id: TASK-001
  objective: Review application architecture
agent:
  identity: ARCHITECT-001
  department: engineering
governance:
  inherit: true
  required:
    - enterprise-governance
    - engineering-governance
resources:
  required:
    - application-specification
    - repository-inventory
  conditional:
    - deployment-documentation
    - security-assessment
permissions:
  repository: read-only
  deployment: prohibited
context:
  loading: progressive
  preserve_mandatory: true
  deduplicate: true
  provenance_required: true
completion:
  deliverable: architecture-review
  verification_required: true

The manifest does not contain the complete context.

It describes how that context must be resolved and assembled.

⸻

16. Execution Lifecycle

An HPCC-compliant operational lifecycle consists of:

Assignment Received
        |
        v
Establish Authority
        |
        v
Resolve Mandatory Governance
        |
        v
Verify Target Environment
        |
        v
Compile Initial Context
        |
        v
Plan Assignment
        |
        v
Retrieve Additional Context
        |
        v
Validate Proposed Action
        |
        v
Execute Authorized Action
        |
        v
Verify Results
        |
        v
Persist Evidence
        |
        v
Report and Release Context

If a mandatory dependency cannot be resolved, the system must suspend the affected operation.

The absence of required information is not permission to invent it.

⸻

17. Context Checkpointing and Recovery

Long-running assignments may exceed the practical working capacity of a single model context.

HPCC addresses this through context checkpointing.

A checkpoint preserves:

* Assignment state.
* Completed operations.
* Outstanding dependencies.
* Relevant decisions.
* Verified observations.
* Artifact references.
* Applicable governance versions.
* Recovery information.

A subsequent execution session reconstructs its working context from authoritative resources and the checkpoint.

Checkpoints must not become independent sources of governing authority.

Applicable governance must be revalidated when an assignment resumes.

This enables continuity across model sessions, agent restarts, infrastructure failures, and model substitutions.

⸻

18. Performance Measurement

HPCC must be evaluated through measurable operational outcomes rather than assumed efficiency.

Recommended performance indicators include:

Metric	Purpose
Input tokens per assignment	Context consumption
Total tokens per completed assignment	End-to-end computational efficiency
Context compilation latency	Retrieval and assembly overhead
Task completion rate	Operational effectiveness
Governance compliance rate	Instruction preservation
Context redundancy ratio	Duplicate-information overhead
Retrieval precision	Relevance of retrieved information
Mandatory context coverage	Completeness of required context
Recovery success rate	Operational continuity
Cost per successful assignment	Economic efficiency
Unauthorized execution rate	Security effectiveness
Source traceability rate	Evidentiary integrity

A conceptual optimization objective is:

Minimize:
    Computational Cost
    Context Redundancy
    Retrieval Latency
Subject to:
    Governance Compliance
    Task Correctness
    Authorization Constraints
    Mandatory Context Coverage
    Evidence Integrity

Token reduction alone is not sufficient evidence of architectural improvement.

A system that consumes fewer tokens while producing inferior or unauthorized results has failed its optimization objective.

⸻

19. Relationship to Existing AI Methodologies

HPCC incorporates concepts from several established disciplines without being identical to any individual methodology.

Methodology	Primary Focus	Relationship to HPCC
Prompt Engineering	Instruction formulation	Supplies individual context components
RAG	External knowledge retrieval	Provides retrieval mechanisms
Context Engineering	Context selection and management	Broader discipline encompassing HPCC
Multi-Agent Systems	Distributed intelligence	Provides organizational execution models
Hierarchical Planning	Objective decomposition	Supports structured delegation
Role-Based Access Control	Authorization	Supports jurisdiction enforcement
Knowledge Graphs	Information relationships	Supports dependency resolution
Compiler Design	Structured transformation	Inspires context compilation
Operating Systems	Resource management	Inspires context lifecycle management

HPCC’s distinguishing architectural proposal is the integration of these mechanisms into a unified, hierarchy-aware, progressively compiled, governance-preserving operational context system.

Its novelty relative to published research would require a formal literature review.

⸻

20. Model Independence

HPCC is designed to remain independent of individual AI model providers.

The organizational architecture should not depend on a specific language model, inference provider, agent framework, or context-window size.

A model adapter may translate compiled context into provider-specific formats.

Organizational Knowledge
          |
          v
    HPCC Compiler
          |
          v
     Model Adapter
          |
    +-----+-----+
    |     |     |
  GPT   Other  Local
 Models Models Models

This separation enables model substitution, workload distribution, cost optimization, and infrastructure flexibility.

Model independence does not imply identical performance across models.

Each model must be evaluated against the operational requirements of its assigned workload.

⸻

21. Application Within Stratagem

Within Stratagem, HPCC would provide the shared context architecture supporting the organization’s specialized agents and operational divisions.

Enterprise governance would remain centrally authoritative.

Departmental governance would define specialized responsibilities.

Individual SOUL.md files would establish agent identities, missions, jurisdictions, and responsibilities.

Operational procedures, strategies, technical documentation, and historical evidence would remain independently maintained resources.

Assignments would reference these resources rather than duplicate their contents.

For example, a trading specialist would compile the applicable trading governance, authorized strategy definitions, current market evidence, account constraints, and execution permissions.

An engineering specialist would compile applicable engineering governance, repository state, technical specifications, assignment requirements, and authorized capabilities.

Neither specialist would need to load the complete organizational knowledge base.

Both would remain governed by the same applicable enterprise-level restrictions.

⸻

22. Reference Implementation Components

A production implementation of HPCC should contain the following logical components.

Component	Responsibility
Governance Resolver	Resolves applicable rules and authority
Organization Registry	Defines departments, agents, and hierarchy
Context Compiler	Assembles operational context
Dependency Resolver	Identifies required resources
Knowledge Registry	Locates authoritative information
Retrieval Engine	Retrieves relevant knowledge
Permission Engine	Validates access and execution authority
Capability Registry	Identifies available tools and skills
Task Orchestrator	Manages assignment lifecycle
Memory Manager	Maintains persistent operational knowledge
Context Budget Manager	Controls context allocation
Model Adapter	Interfaces with inference providers
Audit Engine	Preserves decisions and evidence
Evaluation Engine	Measures performance and compliance
Human Control Interface	Provides oversight and authorization

These components may initially exist within a modular application rather than independent microservices.

Physical separation should be introduced only when operational requirements justify its complexity.

⸻

23. Limitations and Failure Modes

HPCC introduces architectural responsibilities that must be addressed explicitly.

Potential failure modes include:

* Incorrect dependency resolution.
* Missing mandatory governance.
* Stale cached instructions.
* Excessive retrieval latency.
* Incomplete context compilation.
* Incorrect relevance classification.
* Unauthorized cross-department information access.
* Semantic distortion during summarization.
* Overly aggressive context reduction.
* Context poisoning through untrusted sources.
* Conflicting authoritative documents.
* Increased orchestration complexity.

These risks require deterministic validation wherever possible, explicit escalation behavior, reproducible testing, and independent execution controls.

HPCC cannot eliminate the inherent limitations of language models.

It can improve the conditions under which they operate and constrain the consequences of certain failures.

⸻

24. Validation and Research Requirements

Before HPCC can be considered a validated production architecture, its implementation should be evaluated against conventional context-management approaches.

Controlled experiments should compare:

1. Monolithic system prompts.
2. Conventional retrieval-augmented generation.
3. Static hierarchical context inheritance.
4. Progressive context retrieval.
5. Full HPCC compilation.

Identical assignments should be evaluated across comparable models, tools, environments, and knowledge sources.

Testing should measure:

* Task accuracy.
* Token consumption.
* Total execution cost.
* Completion latency.
* Governance compliance.
* Resistance to conflicting instructions.
* Recovery from interrupted execution.
* Scalability across increasing numbers of agents.
* Reliability under changing organizational knowledge.

Claims of efficiency, scalability, and reliability should be supported by reproducible experimental evidence.

⸻

25. Architectural Invariants

An implementation claiming HPCC compliance should preserve the following invariants:

Invariant I — Authority

No context compilation may grant authority absent from its governing sources.

Invariant II — Governance

Mandatory governance must remain available and applicable throughout execution.

Invariant III — Provenance

Material operational information must remain traceable to its source.

Invariant IV — Relevance

Optional context must be justified by operational requirements.

Invariant V — Isolation

Information access must respect organizational jurisdiction and authorization.

Invariant VI — Integrity

Context transformation must preserve material meaning and constraints.

Invariant VII — Continuity

Persistent operational state must remain recoverable independently of a single model session.

Invariant VIII — Verification

Material environmental assumptions must be verified before consequential execution.

Invariant IX — Escalation

Unresolved blocking dependencies must suspend the affected operation.

Invariant X — Accountability

Material actions, decisions, and authorization records must be auditable.

⸻

26. Conclusion

Hierarchical Progressive Context Compilation represents a proposed architectural transition from prompt-centric artificial intelligence toward governed, context-compiled intelligence.

Rather than treating an AI agent as an isolated model supplied with an increasingly large prompt, HPCC treats it as an organizational participant operating within a structured system of authority, knowledge, capabilities, responsibilities, and persistent memory.

Its purpose is not merely to reduce token consumption.

Its purpose is to make artificial intelligence operations more scalable, efficient, maintainable, accountable, and organizationally coherent.

By combining hierarchical inheritance with progressive information acquisition and deliberate context compilation, HPCC establishes a foundation upon which persistent multi-agent organizations can be engineered.

The central architectural proposition is:

Intelligence should not require the continuous possession of all available knowledge. It should require the reliable ability to acquire, validate, and apply the appropriate knowledge under the appropriate authority at the appropriate time.

⸻

STRATAGEM ENGINEERING

HPCC — Hierarchical Progressive Context Compilation

Define globally. Specialize locally. Reference rather than duplicate. Retrieve progressively. Compile deliberately. Execute within authority.
