"use client";

import { useEffect, useState } from "react";

import {
  assignTestCard,
  loadAssignableTestCards,
} from "@/lib/rack-centre/reception-card-assignment-action";

export function ReceptionCardAssign({
  visitId,
  visitorName,
  onAssigned,
}: {
  visitId: string;
  visitorName: string;
  onAssigned: (message: string) => void;
}) {
  const [cards, setCards] = useState<Array<{ cardNumber: string }>>([]);
  const [cardNumber, setCardNumber] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadAssignableTestCards().then((rows) => {
      if (cancelled) {
        return;
      }
      setCards(rows);
      setCardNumber(rows[0]?.cardNumber ?? "");
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [visitId]);

  async function assign() {
    if (!cardNumber || pending) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await assignTestCard(visitId, cardNumber);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      onAssigned(result.message);
    } finally {
      setPending(false);
    }
  }

  if (loading) {
    return <p>Loading available test cards…</p>;
  }
  if (cards.length === 0) {
    return (
      <p>
        No unassigned test card is recorded for this workspace. Reception can only assign a card number that already
        exists and is not active for another visitor.
      </p>
    );
  }

  return (
    <div className="kantech-assign">
      <label className="kantech-field">
        Test card for {visitorName}
        <select className="kantech-select" value={cardNumber} onChange={(event) => setCardNumber(event.target.value)}>
          {cards.map((card) => (
            <option key={card.cardNumber} value={card.cardNumber}>
              {card.cardNumber}
            </option>
          ))}
        </select>
      </label>
      {error ? (
        <p className="notice" role="alert">
          {error}
        </p>
      ) : null}
      <div className="kantech-actions">
        <button type="button" className="btn primary" onClick={() => void assign()} disabled={pending}>
          {pending ? "Assigning…" : "Assign card"}
        </button>
      </div>
    </div>
  );
}
