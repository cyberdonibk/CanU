# CanYou Security Rules Specification (Phase 0 — Payload-First TDD)

## Data Invariants
1. **PII Isolation**: User email, phone number, and exact street addresses reside only in `/users/{userId}/private/info` and are readable/writable solely by the owning user or an email-verified admin.
2. **No Self-Privilege Escalation**: Users cannot write `/admins/{uid}`, cannot set `isVerifiedProvider: true` on `/users/{uid}`, and cannot set `verificationStatus: 'VERIFIED'` on `/providers/{providerId}`.
3. **Request & Offer Ownership**: Only the request owner (`customerId == request.auth.uid`) can create/cancel/award a request. Only the offering provider (`providerId == request.auth.uid`) can create/withdraw an offer, and offers must reference an existing parent request (`exists(...)`).
4. **Order Immutability & Financial Integrity**: Once an order is created, `customerId`, `providerId`, `agreedAmountNgn`, `commissionRatePct`, `commissionAmountNgn`, `providerNetNgn`, and `createdAt` are immutable for non-admin users. Terminal order states (`COMPLETED`, `REFUNDED`) cannot be mutated by non-admin users.
5. **Audit Trail Immutability**: `/audit_logs/{logId}` records can only be created by verified admins and can never be updated or deleted.
6. **Temporal Integrity**: All `createdAt` fields on new documents must equal `request.time`, and `updatedAt` fields must equal `request.time`.

## The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Self-Admin Spoof**: Signed-in non-admin writes `/admins/{uid}` with `{"role": "super_admin"}`.
2. **Shadow Field Injection on User Create**: User creates `/users/{uid}` including `"isVerifiedProvider": true`.
3. **PII Blanket Read**: Signed-in User B reads `/users/{userA}/private/info`.
4. **Cross-Customer Request Hijack**: User B updates `/requests/{reqA}` `status` to `"CANCELLED"`.
5. **Provider Self-Verification**: Provider updates `/providers/{uid}` setting `verificationStatus: "VERIFIED"`.
6. **Orphaned Offer Write**: Provider creates `/requests/nonexistent_req_id/offers/off1`.
7. **Offer Price Tampering After Acceptance**: Provider updates `/requests/{reqId}/offers/{offId}` `amountNgn` when `status == "ACCEPTED"`.
8. **Order Amount Manipulation**: Customer updates `/orders/{orderId}` modifying `agreedAmountNgn` or `commissionAmountNgn`.
9. **Terminal Order Reopen**: Provider updates `/orders/{orderId}` from `COMPLETED` back to `IN_PROGRESS`.
10. **Audit Log Deletion**: Admin or user attempts `delete` on `/audit_logs/{logId}`.
11. **ID Poisoning**: Client writes `/requests/{256-char-invalid-id}` with invalid characters.
12. **Timestamp Backdating**: Client creates `/requests/{id}` with `createdAt` set to a fake past client timestamp instead of `request.time`.
