import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  assessReturningVisitor,
  nextPreCheckStep,
  previousPreCheckStep,
  prefillVisitorProfile,
  readVisitorDesignation,
} from "./returning-visitor";

describe("returning visitors", () => {
  it("reuses a verified identity and a current induction", () => {
    const assessment = assessReturningVisitor({
      priorCompletedPreCheckIns: 1,
      priorCheckIns: 1,
      identityStatus: "Verified",
      hseDisplayStatus: "Completed",
    });
    assert.equal(assessment.returning, true);
    assert.equal(assessment.identityReuse, "reuse");
    assert.equal(assessment.hseReuse, true);
    assert.equal(nextPreCheckStep(1, assessment), 4);
    assert.equal(previousPreCheckStep(4, assessment), 1);
  });

  it("asks for a new identity check when verification failed or needs review", () => {
    for (const identityStatus of ["Failed", "Manual review"]) {
      const assessment = assessReturningVisitor({
        priorCompletedPreCheckIns: 1,
        priorCheckIns: 0,
        identityStatus,
        hseDisplayStatus: "Completed",
      });
      assert.equal(assessment.identityReuse, "reverify");
      assert.equal(nextPreCheckStep(1, assessment), 2);
    }
  });

  it("requires a new induction when the previous one has expired", () => {
    const assessment = assessReturningVisitor({
      priorCompletedPreCheckIns: 1,
      priorCheckIns: 0,
      identityStatus: "Verified",
      hseDisplayStatus: "Expired",
    });
    assert.equal(assessment.hseReuse, false);
    assert.equal(nextPreCheckStep(1, assessment), 3);
  });

  it("keeps a first visit on the full path", () => {
    const assessment = assessReturningVisitor({
      priorCompletedPreCheckIns: 0,
      priorCheckIns: 0,
      identityStatus: "Not started",
      hseDisplayStatus: "Not started",
    });
    assert.equal(assessment.returning, false);
    assert.equal(nextPreCheckStep(1, assessment), 2);
  });

  it("fills empty profile fields and reads designation from the request snapshot", () => {
    const filled = prefillVisitorProfile(
      {
        visitorName: "",
        email: "",
        phone: "",
        company: "Typed Co",
        designation: "",
      },
      {
        visitorName: "Ada Okonkwo",
        email: "ada@example.com",
        phone: "08030000000",
        company: "Stored Co",
        designation: "Engineer",
      },
    );
    assert.equal(filled.visitorName, "Ada Okonkwo");
    assert.equal(filled.company, "Typed Co");
    assert.equal(filled.designation, "Engineer");
    assert.equal(
      readVisitorDesignation(
        { visitors: [{ email: "ada@example.com", designation: "Field Engineer" }] },
        "Ada@example.com",
      ),
      "Field Engineer",
    );
  });
});
