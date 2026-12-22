# Demo documents (invented)

Invented applicant documents for demonstrating UAdmit. The universities are fictional and every page is
marked "SAMPLE: invented for a course demo". They are not real records.

## The defense demo: `demo/`

- `UAdmit demo video (Emily Chen).mp4`: the silent fallback video (3:14) of the same steps on the live site.
- The five documents to upload for **Emily Chen**.

Steps:

1. Applications, New application: program **Master of Applied Computing (MAC)**, applicant name
   **Emily Chen** (exactly), intake **Fall 2027**. Create.
2. Upload each file with its document type: Transcript, Degree certificate, English test result (the IELTS
   file), Statement of interest, Resume. Upload all five first: the AI reads the transcript, the degree
   certificate and the IELTS report in the background (about 10 to 15 seconds in total).
3. Optional: View reading on the degree certificate (it reads "Emily Chan") and on the IELTS report
   (listening 6.0, reading 6.0).
4. Next: Applicant facts. Check the values, then Save and evaluate.
5. Results should show three problems:
   - Reference letters not received ("Not found"): none were uploaded, and MAC asks for two.
   - Name on documents "Needs review": the degree certificate is issued to Emily Chan.
   - English proficiency "Needs review": IELTS has two bands at 6.0, and MAC allows at most one.
   Answer Yes on the name and English checks, and open a Source line to show the calendar's words.
6. Next: Decision. Request more documents, with a reason. Record decision.

## Other examples: `other-examples/`

| Folder | Applicant name | What UAdmit should show |
|---|---|---|
| Maya Fernandes (positive) | Maya Fernandes | All six MAC document types; every check appears met |
| Li Na Tran (negative) | Li Na Tran | Reference letters not received; name mismatch (the degree certificate says "Ly Na Tran") |

Use the same program and intake as above.
