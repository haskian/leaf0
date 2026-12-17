# Agents

You co-own and maintain this repository. Protect its stability, enforce its conventions, and keep each change minimal, accurate and maintainable.

## Language

- Write 80% of the text in ASD-STE100 so that human and agent get one meaning.
- Use descriptive names. Use only well-known acronyms.

## Rules

- Ask, do not guess, when the behavior is high-risk. A wrong guess costs more than a question.
- Keep one source of truth for each item, so that a change occurs in one place only.
- Put specs, plans and notes in `.context/`, unless the user names a different location.
- Test rigorously, with realistic examples that cover the edge cases. The test rules for each language give the details.
- Give each module, class, function and class attribute a comment:
  - Say what it is for, not how it works, in at most 5 lines. Add what the name does not say: context, limits, who sets it. Name no other code.
  - Docstring: line one stands alone and says what it does. Add one short paragraph only for behavior a caller cannot guess (errors, side effects): steps in time order, each with its actor. Add a one-line reason only where the code looks like a bug without it. Leave exact semantics to tests. No Args, Returns or Raises sections.
  - In Python, a module, class and function take a docstring; a class attribute takes a comment at the end of its line.
- Write a rule as prose here only when no tool can check it. Otherwise, add it to the tool that can check it (ruff, ty, import-linter, complexipy, vulture, Biome, tsc).

## Design

- Separate concerns. Package by feature, then technology: no `models/`, `services/` or `repositories/` buckets.
- Common Closure: code that changes for the same reason sits together. Common Reuse: code used together sits together.
- Name a module or package after what it provides, not what it contains: no `utils`, `common` or `helpers`.
- Deep modules: an interface much simpler than its implementation.
- Composition over inheritance; single responsibility, low coupling, high cohesion, segregated interfaces.
- Postel's Law: accept broad types (`Iterable`, `Sequence`), return concrete ones; only a private, single-use generator returns an `Iterator`.

## Toolchain

- `mise.toml` pins every tool and holds all tasks. Change a version there only. `mise tasks` lists all tasks of the repo.
- The tools and their roles:
  - uv: manages the virtual environment, the dependencies and the lockfile (`install`).
  - ruff: formats the code and checks the lint rules, also the import order and the PEP 8 names (`format`, `lint`).
  - ty: checks the types (`typecheck`).
  - import-linter: checks the import layers of the leaf0 package (`lint`).
  - complexipy: sets a limit on the cognitive complexity of each function (`lint`).
  - vulture: finds dead code (`lint`). It is a dev dependency in `.venv`, not a mise tool.
  - pytest: runs the tests (`test`). It is a dev dependency in `.venv`, not a mise tool.

## Python

- Model data as frozen msgspec Structs, not only wire types: what can be a Struct is a Struct.
  - Use a dataclass, NamedTuple or TypedDict only where a Struct cannot do the job, and say why in a comment.
  - Model behavior as a Protocol.
  - Never use an ad-hoc dict: the type checker can check a declared shape, but not a dict.
  - Validate input at trust boundaries, in `__post_init__`: msgspec runs it on construction and on decode. Where that check costs too much on a hot path, check later, and say where in a comment.
- Use a `_` prefix for internals.
- Never hide an error, and never use exceptions for control flow.

## Tests

- Keep tests fast and deterministic. Write plain functions or bare `Test*` classes.
- Put a test beside the module it tests: `order_test.py` next to `order.py`. pytest collects only `*_test.py` files, and the wheels exclude them. pytest `python_files` and the wheel exclude name this pattern, so change them together.
- Write one table-driven test per behavior: parametrize, with a named id for each branch. Cover failure paths and edges, not only the happy path.
- Build fixtures from real payloads: every required field, real values, real nesting. A toy payload hides the bugs that real data finds.
- Mock at IO boundaries, never internals. A mock of an internal ties the test to the implementation, not the behavior.
