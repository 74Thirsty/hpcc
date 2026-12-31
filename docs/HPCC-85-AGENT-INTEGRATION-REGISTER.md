# Stratagem 85-Position Integration Register

Source: HPCC-EXD-20261231-006-A008. Canonical source: `organizations/stratagem/registry/positions.yaml`.

The canonical HPCC position and hierarchy fields are complete and runtime-consumed. Paperclip agent UUIDs, Hermes profile IDs, gateway session IDs, and live controlled task results are not fabricated; those fields remain external-binding gates until authorized Paperclip API authentication is available.

| # | Position | Stable ID | Department | Hierarchy | HPCC canonical | External binding |
|---:|---|---|---|---|---|---|
| 01 | CEO | ceo | executive | ceo | CANONICAL PASS | EXTERNAL BLOCKED |
| 02 | CFO | cfo | executive | ceo → cfo | CANONICAL PASS | EXTERNAL BLOCKED |
| 03 | COO | coo | executive | ceo → coo | CANONICAL PASS | EXTERNAL BLOCKED |
| 04 | Head of Accounting & Tax | head-of-accounting-tax | accounting-tax | ceo → cfo → head-of-accounting-tax | CANONICAL PASS | EXTERNAL BLOCKED |
| 05 | Accountant | accountant | accounting-tax | ceo → cfo → accountant | CANONICAL PASS | EXTERNAL BLOCKED |
| 06 | Tax Specialist | tax-specialist | accounting-tax | ceo → cfo → tax-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 07 | Head of Finance | head-finance | finance | ceo → cfo → head-finance | CANONICAL PASS | EXTERNAL BLOCKED |
| 08 | Chief Trading Strategist | chief-trading-strategist | finance | ceo → cfo → head-finance → chief-trading-strategist | CANONICAL PASS | EXTERNAL BLOCKED |
| 09 | Equity Specialist | equity-specialist | finance | ceo → cfo → head-finance → chief-trading-strategist → equity-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 10 | Forex Specialist | forex-specialist | finance | ceo → cfo → head-finance → chief-trading-strategist → forex-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 11 | Cryptocurrency Specialist | cryptocurrency-specialist | finance | ceo → cfo → head-finance → chief-trading-strategist → cryptocurrency-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 12 | Futures Specialist | futures-specialist | finance | ceo → cfo → head-finance → chief-trading-strategist → futures-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 13 | Options Specialist | options-specialist | finance | ceo → cfo → head-finance → chief-trading-strategist → options-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 14 | Head of Research | head-research | finance | ceo → cfo → head-finance → head-research | CANONICAL PASS | EXTERNAL BLOCKED |
| 15 | Market Intelligence Analyst | market-intelligence-analyst | finance | ceo → cfo → head-finance → head-research → market-intelligence-analyst | CANONICAL PASS | EXTERNAL BLOCKED |
| 16 | Financial News Analyst | financial-news-analyst | finance | ceo → cfo → head-finance → head-research → financial-news-analyst | CANONICAL PASS | EXTERNAL BLOCKED |
| 17 | Quantitative Researcher | quantitative-researcher | finance | ceo → cfo → head-finance → head-research → quantitative-researcher | CANONICAL PASS | EXTERNAL BLOCKED |
| 18 | Economist | economist | finance | ceo → cfo → head-finance → head-research → economist | CANONICAL PASS | EXTERNAL BLOCKED |
| 19 | Mathematician | mathematician | finance | ceo → cfo → head-finance → head-research → mathematician | CANONICAL PASS | EXTERNAL BLOCKED |
| 20 | Physicist | physicist | finance | ceo → cfo → head-finance → head-research → physicist | CANONICAL PASS | EXTERNAL BLOCKED |
| 21 | Portfolio Manager | portfolio-manager | finance | ceo → cfo → head-finance → portfolio-manager | CANONICAL PASS | EXTERNAL BLOCKED |
| 22 | Capital Allocation Specialist | capital-allocation-specialist | finance | ceo → cfo → head-finance → portfolio-manager → capital-allocation-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 23 | Performance Analyst | performance-analyst | finance | ceo → cfo → head-finance → portfolio-manager → performance-analyst | CANONICAL PASS | EXTERNAL BLOCKED |
| 24 | Risk Manager | risk-manager | finance | ceo → cfo → head-finance → risk-manager | CANONICAL PASS | EXTERNAL BLOCKED |
| 25 | Risk Analyst | risk-analyst | finance | ceo → cfo → head-finance → risk-manager → risk-analyst | CANONICAL PASS | EXTERNAL BLOCKED |
| 26 | Head of Execution | head-execution | finance | ceo → cfo → head-finance → head-execution | CANONICAL PASS | EXTERNAL BLOCKED |
| 27 | Execution Specialist | execution-specialist | finance | ceo → cfo → head-finance → head-execution → execution-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 28 | Account Reconciliation Specialist | account-reconciliation-specialist | finance | ceo → cfo → head-finance → head-execution → account-reconciliation-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 29 | Head of Marketing & Sales | head-of-marketing-sales | marketing-sales | ceo → cfo → head-of-marketing-sales | CANONICAL PASS | EXTERNAL BLOCKED |
| 30 | Affiliate Marketing Director | affiliate-marketing-director | marketing-sales | ceo → cfo → affiliate-marketing-director | CANONICAL PASS | EXTERNAL BLOCKED |
| 31 | Social Media Director | social-media-director | marketing-sales | ceo → cfo → social-media-director | CANONICAL PASS | EXTERNAL BLOCKED |
| 32 | E-Commerce Specialist | e-commerce-specialist | marketing-sales | ceo → cfo → e-commerce-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 33 | Campaign Manager | campaign-manager | marketing-sales | ceo → cfo → campaign-manager | CANONICAL PASS | EXTERNAL BLOCKED |
| 34 | Sales Specialist | sales-specialist | marketing-sales | ceo → cfo → sales-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 35 | Customer Retention Specialist | customer-retention-specialist | marketing-sales | ceo → cfo → customer-retention-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 36 | Head of Engineering | head-engineering | engineering | ceo → coo → head-engineering | CANONICAL PASS | EXTERNAL BLOCKED |
| 37 | Principal Systems Architect | principal-systems-architect | engineering | ceo → coo → head-engineering → principal-systems-architect | CANONICAL PASS | EXTERNAL BLOCKED |
| 38 | AI & Agent Engineer | ai-agent-engineer | engineering | ceo → coo → head-engineering → ai-agent-engineer | CANONICAL PASS | EXTERNAL BLOCKED |
| 39 | Context Compilation Engineer | context-compilation-engineer | engineering | ceo → coo → head-engineering → context-compilation-engineer | CANONICAL PASS | EXTERNAL BLOCKED |
| 40 | Python Developer | python-developer | engineering | ceo → coo → head-engineering → python-developer | CANONICAL PASS | EXTERNAL BLOCKED |
| 41 | Quantitative Software Engineer | quantitative-software-engineer | engineering | ceo → coo → head-engineering → quantitative-software-engineer | CANONICAL PASS | EXTERNAL BLOCKED |
| 42 | JavaScript Developer | javascript-developer | engineering | ceo → coo → head-engineering → javascript-developer | CANONICAL PASS | EXTERNAL BLOCKED |
| 43 | Node.js Developer | node-js-developer | engineering | ceo → coo → head-engineering → node-js-developer | CANONICAL PASS | EXTERNAL BLOCKED |
| 44 | React Developer | react-developer | engineering | ceo → coo → head-engineering → react-developer | CANONICAL PASS | EXTERNAL BLOCKED |
| 45 | SVG Specialist | svg-specialist | engineering | ceo → coo → head-engineering → svg-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 46 | Blockchain Architect | blockchain-architect | engineering | ceo → coo → head-engineering → blockchain-architect | CANONICAL PASS | EXTERNAL BLOCKED |
| 47 | Solidity Developer | solidity-developer | engineering | ceo → coo → head-engineering → solidity-developer | CANONICAL PASS | EXTERNAL BLOCKED |
| 48 | Vyper Developer | vyper-developer | engineering | ceo → coo → head-engineering → vyper-developer | CANONICAL PASS | EXTERNAL BLOCKED |
| 49 | Foundry Specialist | foundry-specialist | engineering | ceo → coo → head-engineering → foundry-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 50 | Data Engineer | data-engineer | engineering | ceo → coo → head-engineering → data-engineer | CANONICAL PASS | EXTERNAL BLOCKED |
| 51 | Database / SQL Engineer | database-sql-engineer | engineering | ceo → coo → head-engineering → database-sql-engineer | CANONICAL PASS | EXTERNAL BLOCKED |
| 52 | API Integration Engineer | api-integration-engineer | engineering | ceo → coo → head-engineering → api-integration-engineer | CANONICAL PASS | EXTERNAL BLOCKED |
| 53 | MCP Integration Engineer | mcp-integration-engineer | engineering | ceo → coo → head-engineering → mcp-integration-engineer | CANONICAL PASS | EXTERNAL BLOCKED |
| 54 | Cloud Engineer | cloud-engineer | engineering | ceo → coo → head-engineering → cloud-engineer | CANONICAL PASS | EXTERNAL BLOCKED |
| 55 | Linux Systems Engineer | linux-systems-engineer | engineering | ceo → coo → head-engineering → linux-systems-engineer | CANONICAL PASS | EXTERNAL BLOCKED |
| 56 | Network Engineer | network-engineer | engineering | ceo → coo → head-engineering → network-engineer | CANONICAL PASS | EXTERNAL BLOCKED |
| 57 | DevOps Engineer | devops-engineer | engineering | ceo → coo → head-engineering → devops-engineer | CANONICAL PASS | EXTERNAL BLOCKED |
| 58 | Cryptography Specialist | cryptography-specialist | engineering | ceo → coo → head-engineering → cryptography-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 59 | Application Security Engineer | application-security-engineer | engineering | ceo → coo → head-engineering → application-security-engineer | CANONICAL PASS | EXTERNAL BLOCKED |
| 60 | Game Designer | game-designer | engineering | ceo → coo → head-engineering → game-designer | CANONICAL PASS | EXTERNAL BLOCKED |
| 61 | Game Developer | game-developer | engineering | ceo → coo → head-engineering → game-developer | CANONICAL PASS | EXTERNAL BLOCKED |
| 62 | Head of Cybersecurity | head-of-cybersecurity | cybersecurity | ceo → coo → head-of-cybersecurity | CANONICAL PASS | EXTERNAL BLOCKED |
| 63 | Security Analyst | security-analyst | cybersecurity | ceo → coo → security-analyst | CANONICAL PASS | EXTERNAL BLOCKED |
| 64 | Threat Intelligence Analyst | threat-intelligence-analyst | cybersecurity | ceo → coo → threat-intelligence-analyst | CANONICAL PASS | EXTERNAL BLOCKED |
| 65 | Vulnerability Assessment Specialist | vulnerability-assessment-specialist | cybersecurity | ceo → coo → vulnerability-assessment-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 66 | Digital Forensics Specialist | digital-forensics-specialist | cybersecurity | ceo → coo → digital-forensics-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 67 | Incident Response Specialist | incident-response-specialist | cybersecurity | ceo → coo → incident-response-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 68 | Security Systems Specialist | security-systems-specialist | cybersecurity | ceo → coo → security-systems-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 69 | Head of Gaming | head-of-gaming | gaming | ceo → coo → head-of-gaming | CANONICAL PASS | EXTERNAL BLOCKED |
| 70 | Gaming Research Analyst | gaming-research-analyst | gaming | ceo → coo → gaming-research-analyst | CANONICAL PASS | EXTERNAL BLOCKED |
| 71 | Probability Analyst | probability-analyst | gaming | ceo → coo → probability-analyst | CANONICAL PASS | EXTERNAL BLOCKED |
| 72 | Statistical Analyst | statistical-analyst | gaming | ceo → coo → statistical-analyst | CANONICAL PASS | EXTERNAL BLOCKED |
| 73 | Gaming Risk Analyst | gaming-risk-analyst | gaming | ceo → coo → gaming-risk-analyst | CANONICAL PASS | EXTERNAL BLOCKED |
| 74 | Editor-in-Chief | editor-in-chief | publishing | ceo → coo → editor-in-chief | CANONICAL PASS | EXTERNAL BLOCKED |
| 75 | Writer | writer | publishing | ceo → coo → writer | CANONICAL PASS | EXTERNAL BLOCKED |
| 76 | Fact-Checker | fact-checker | publishing | ceo → coo → fact-checker | CANONICAL PASS | EXTERNAL BLOCKED |
| 77 | Copy Editor | copy-editor | publishing | ceo → coo → copy-editor | CANONICAL PASS | EXTERNAL BLOCKED |
| 78 | Technical Writer | technical-writer | publishing | ceo → coo → technical-writer | CANONICAL PASS | EXTERNAL BLOCKED |
| 79 | Publishing Specialist | publishing-specialist | publishing | ceo → coo → publishing-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 80 | General Counsel | general-counsel | legal | ceo → general-counsel | CANONICAL PASS | EXTERNAL BLOCKED |
| 81 | Criminal Law Specialist | criminal-law-specialist | legal | ceo → criminal-law-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 82 | Civil Litigation Specialist | civil-litigation-specialist | legal | ceo → civil-litigation-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 83 | Family Law Specialist | family-law-specialist | legal | ceo → family-law-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 84 | Legal Research Specialist | legal-research-specialist | legal | ceo → legal-research-specialist | CANONICAL PASS | EXTERNAL BLOCKED |
| 85 | Legal Secretary | legal-secretary | legal | ceo → legal-secretary | CANONICAL PASS | EXTERNAL BLOCKED |
