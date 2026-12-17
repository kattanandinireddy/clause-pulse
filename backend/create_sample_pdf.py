from pathlib import Path
from fpdf import FPDF


def create_sample_pdf() -> Path:
    """Generate a realistic 4-page tender/RFP PDF for testing ClausePulse."""
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=18)

    pages = [
        {
            "title": "REQUEST FOR PROPOSAL (RFP) - ENTERPRISE CLOUD MODERNIZATION",
            "subtitle": "Page 1: Overview & Submission Deadlines",
            "paragraphs": [
                (
                    "1.1 Purpose of this RFP: Apex Global Logistics invites qualified technology "
                    "vendors to submit proposals for modernizing our core supply-chain analytics "
                    "platform. All responses must adhere strictly to the schedule and commercial "
                    "terms outlined in this document."
                ),
                (
                    "1.2 Submission Deadline: All technical and commercial proposals must be "
                    "submitted electronically no later than March 31, 2027 at 5:00 PM IST. "
                    "Late submissions will be automatically rejected by the procurement portal."
                ),
                (
                    "1.3 Pre-Bid Clarification Timeline: Vendors may submit written clarification "
                    "questions before March 15, 2027. Final responses will be published within "
                    "5 business days of the clarification cutoff."
                ),
                (
                    "1.4 Proposal Validity: Submitted bids must remain valid until June 30, 2027 "
                    "from the closing date of this tender."
                ),
            ],
        },
        {
            "title": "SECTION 2: VENDOR ELIGIBILITY & QUALIFICATION CRITERIA",
            "subtitle": "Page 2: Mandatory Technical & Financial Eligibility",
            "paragraphs": [
                (
                    "2.1 Minimum Annual Turnover: The bidding vendor must demonstrate a minimum "
                    "average annual turnover of USD 5,000,000 over the last three audited "
                    "financial years."
                ),
                (
                    "2.2 Security & Quality Certifications: The vendor must hold active ISO 27001 "
                    "and ISO 9001 certifications at the time of bid submission. Uncertified "
                    "subcontractors are not permitted to access production data."
                ),
                (
                    "2.3 Relevant Track Record: Eligibility requires at least three completed "
                    "enterprise cloud migration engagements within the past five years, each "
                    "with a contract value exceeding USD 500,000."
                ),
                (
                    "2.4 Legal Registration: The bidder must be a registered legal entity in good "
                    "standing and must not have been blacklisted by any government or enterprise "
                    "procurement authority."
                ),
            ],
        },
        {
            "title": "SECTION 3: PAYMENT TERMS & COMMERCIAL MILESTONES",
            "subtitle": "Page 3: Invoicing Schedule & Retainer Rules",
            "paragraphs": [
                (
                    "3.1 Milestone-Based Payment Terms: All fees shall be invoiced in USD according "
                    "to the following schedule: 20% advance upon contract signing, 40% upon "
                    "User Acceptance Testing (UAT) sign-off, and 40% upon final production go-live."
                ),
                (
                    "3.2 Invoice Settlement Window: Approved vendor invoices shall be paid on a "
                    "Net 45 days basis from the date of receipt of a valid, undisputed invoice "
                    "via electronic bank transfer."
                ),
                (
                    "3.3 Travel & Expense Reimbursement: Pre-approved out-of-pocket travel expenses "
                    "will be reimbursed at actuals, capped at 5% of total professional service fees."
                ),
                (
                    "3.4 Withholding Tax & Retention: A 10% performance retention amount will be "
                    "held from each milestone invoice and released 90 calendar days after "
                    "successful warranty completion."
                ),
            ],
        },
        {
            "title": "SECTION 4: SERVICE LEVEL AGREEMENT (SLA) & PENALTIES",
            "subtitle": "Page 4: Liquidated Damages, Uptime & Termination",
            "paragraphs": [
                (
                    "4.1 Liquidated Damages for Late Delivery: In the event of delayed milestone "
                    "delivery beyond the agreed deadline, the vendor shall pay liquidated damages "
                    "equal to 0.5% of the total contract value per week of delay, up to a maximum "
                    "penalty cap of 10%."
                ),
                (
                    "4.2 Uptime SLA & Service Credits: The production platform must maintain 99.95% "
                    "monthly uptime. Failure to meet this SLA will result in a 5% monthly fee "
                    "deduction for every 0.1% drop below target availability."
                ),
                (
                    "4.3 Performance Security Forfeiture: If the vendor fails to mobilize the "
                    "project team within 14 calendar days of contract award, Apex Global Logistics "
                    "reserves the right to forfeit the entire bid security deposit."
                ),
                (
                    "4.4 Termination for Material Breach: Either party may terminate the agreement "
                    "with 30 days written notice in the event of an uncured material breach, and "
                    "the vendor shall indemnify the client against third-party IP claims."
                ),
            ],
        },
    ]

    for page_data in pages:
        pdf.add_page()
        pdf.set_font("Helvetica", "B", 14)
        pdf.cell(0, 10, page_data["title"], new_x="LMARGIN", new_y="NEXT")
        pdf.set_font("Helvetica", "I", 10)
        pdf.set_text_color(90, 95, 115)
        pdf.cell(0, 8, page_data["subtitle"], new_x="LMARGIN", new_y="NEXT")
        pdf.ln(4)

        pdf.set_text_color(20, 24, 40)
        pdf.set_font("Helvetica", "", 11)
        for para in page_data["paragraphs"]:
            pdf.multi_cell(0, 7, para)
            pdf.ln(4)

    output_path = Path(__file__).resolve().parent / "sample_tender_rfp.pdf"
    pdf.output(str(output_path))
    print(f"Generated sample PDF at: {output_path}")
    return output_path


if __name__ == "__main__":
    create_sample_pdf()
