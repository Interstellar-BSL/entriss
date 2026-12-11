# Audit log visitor name backfill

Date: 11 December 2026

Three older audit rows name a request and leave the visitor blank. A safe backfill does not exist for them. The visitor cell stays empty. No names were written back to the store.

## Rows

| When | Event | Request | Visitor |
|---|---|---|---|
| 11 Dec 2026, 6:57 AM | Invitation resent | REQ0000058014 | empty |
| 11 Dec 2026, 6:21 AM | Visitor added | REQ0000058014 | empty |
| 10 Dec 2026, 10:30 AM | Visitor added | REQ0000057996 | empty |

The other five rows in this workspace already show a visitor: Omosemba Michael on REQ0000032581, and Samuel Adebanji on REQ0000058014.

## What was checked

Each blank row has an access request in this workspace. Each stored visitor id is not a visitor in this workspace. The request-visitor id on the row is also not a request visitor in this workspace.

REQ0000058014 has three visitors in this workspace: Samuel Adebanji, Ibukunoluwa Ogunkuade, and Miracle Ekulide. REQ0000057996 has two: Alawiye lateef and Ngozi Batch.

The invitation’s recipient address is the workspace address `noreply@entriss.com`. It does not identify one of the people on the request.

A single-visitor request can use that one person. Neither of these requests has a single visitor.

## Why a name was not filled in

Choosing one person from two or three people on the request would be a guess. Matching the invitation address does not point at a visitor. Using a visitor id or request-visitor id from outside this workspace would attach a person who is not in this workspace’s records.

The register already resolves a name when the stored visitor is in this workspace, and when a request has exactly one visitor. Those paths are unchanged. They do not cover these three rows.

## Limitation

Invitation resent and visitor added stay blank for these requests until an event stores a visitor id that belongs to this workspace. New visitor-added and invitation events that record an in-workspace visitor will show that name. These three historical rows will not.
