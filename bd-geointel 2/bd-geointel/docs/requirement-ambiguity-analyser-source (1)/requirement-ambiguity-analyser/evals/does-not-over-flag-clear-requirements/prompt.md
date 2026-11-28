---
tags: [requirement-ambiguity-analyser]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Quick sanity check on this login-lockout section before it goes to the architect. Anything ambiguous?

REQ-101 The system shall lock a user account after 5 consecutive failed login attempts within 10 minutes.
REQ-102 When an account is locked, the system shall send an email to the registered address within 60 seconds (95th percentile) of the lock event.
REQ-103 A locked account shall be unlocked automatically 30 minutes after the lock event, or immediately by a user with the Administrator role.
REQ-104 The system shall display the message "Invalid username or password" for any failed login, without indicating which field was incorrect.
REQ-105 The system shall log every failed login attempt with timestamp, username and source IP address.
REQ-106 Locked accounts shall be handled appropriately by the support team.
