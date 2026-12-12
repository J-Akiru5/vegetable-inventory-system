# Documentation

| Doc                                  | Purpose                                                                           |
| ------------------------------------ | --------------------------------------------------------------------------------- |
| [`../PRODUCT.md`](../PRODUCT.md)     | Users, jobs, scope, success signals                                               |
| [`../DESIGN.md`](../DESIGN.md)       | Palette, typography, layout, motion, anti-slop rules                              |
| [`../README.md`](../README.md)       | Quick start, scripts, repo map, offline behaviour                                 |
| [`../AGENTS.md`](../AGENTS.md)       | Branch policy, SSOT rule, ownership, definition of done                           |
| [`api.md`](api.md)                   | Human-readable API summary; the frozen contract lives in `.ssot/contracts/api.md` |
| [`architecture.md`](architecture.md) | Module boundaries, data flow, offline replay                                      |
| [`templates/`](templates/)           | Page, API route, and repository templates                                         |

## Source of truth

The coordination SSOT is the `ssot` branch, checked out at:

`C:\Users\Lenovo\Dev\vegetable-inventory-system-ssot`

Read `.ssot/SSOT.md` and `.ssot/contracts/api.md` there before changing a contract. The root copies are
for convenience; the `ssot` branch wins if they disagree.
