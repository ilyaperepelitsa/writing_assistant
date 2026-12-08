"""The three synthetic source texts of plan 6.1. Every offset in part 6 depends on these bytes."""

NOTES = (
    "Atlas cutover notes, 7 December\n"
    "- Reconciliation test run on 4 December: 11 of 38 merchant accounts still fail reconciliation.\n"
    "- Vendor says the ledger fix ships on 9 January. No earlier build is available.\n"
    "- If we cut over on 14 January with failing accounts, finance has to reconcile by hand. "
    "Last time that took 6 working days.\n"
    "- Support has no trained cover for the week of 11 January.\n"
    "- New date we can hold: 28 January.\n"
)

JOB_POSTING = (
    "Senior Data Engineer, Halden Energy\n"
    "What you will do\n"
    "- Own the batch and streaming pipelines that feed our grid forecasting models.\n"
    "- Cut data delivery times for the forecasting team.\n"
    "What we need\n"
    "- 5+ years building production data pipelines.\n"
    "- Hands-on experience with Spark and Airflow.\n"
    "- Experience leading a small team or mentoring engineers.\n"
)

RESUME = (
    "Maya Chen\n"
    "Data Engineer, Brightline Logistics, 2019 to 2026\n"
    "- Rebuilt the nightly routing pipeline in Spark; runtime fell from 6 hours to 50 minutes.\n"
    "- Moved 120 scheduled jobs from cron to Airflow.\n"
    "- Mentored 4 junior engineers; two were promoted to mid-level.\n"
    "Analyst, Corvid Analytics, 2017 to 2019\n"
)

# (label, kind, text, length, sha256 of the UTF-8 bytes), as printed in 6.1.
SOURCES = {
    "notes": (
        "Cutover notes",
        "notes",
        NOTES,
        426,
        "20040c2095ef54745832a945d715762c7709ba4298a6120ed828be0316b1b23c",
    ),
    "job_posting": (
        "Job posting",
        "job_posting",
        JOB_POSTING,
        348,
        "5a1e8d48be322b9e3fb8f35ba87cde8d8efea6dd3b986a39176383a710b6b387",
    ),
    "resume": (
        "Resume",
        "resume",
        RESUME,
        302,
        "1a562da4809bf12eee5b521cd3cd146e5434eacbcf785f51ab28bb998ae6955a",
    ),
}

# The eleven quotes of 6.1: (source key, locator, exact words).
QUOTES = [
    ("notes", "chars:73-125", "11 of 38 merchant accounts still fail reconciliation"),
    ("notes", "chars:141-174", "the ledger fix ships on 9 January"),
    ("notes", "chars:295-329", "Last time that took 6 working days"),
    ("notes", "chars:333-388", "Support has no trained cover for the week of 11 January"),
    ("job_posting", "chars:199-242", "5+ years building production data pipelines"),
    ("job_posting", "chars:246-288", "Hands-on experience with Spark and Airflow"),
    ("job_posting", "chars:292-346", "Experience leading a small team or mentoring engineers"),
    ("resume", "chars:10-59", "Data Engineer, Brightline Logistics, 2019 to 2026"),
    ("resume", "chars:109-148", "runtime fell from 6 hours to 50 minutes"),
    ("resume", "chars:152-197", "Moved 120 scheduled jobs from cron to Airflow"),
    ("resume", "chars:201-260", "Mentored 4 junior engineers; two were promoted to mid-level"),
]
