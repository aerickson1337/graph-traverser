# Evals: do the commands help a coding agent?

Problems with a graph for a coding agent to solve. Code decides whether an answer is right,
never a model or an opinion. Use them before you claim that a command, or a text for agents,
makes agents better.

## The cases

The **hard** cases are about a parcel company with about 4,000 vertices and 14,000 edges. What
is wrong, or what is asked for, is not in the code. Each is graded part by part.

| Case | The agent has to |
|---|---|
| `audit` | find what went wrong in an import: nine kinds of mistake, of which `check` sees four |
| `closed-program` | find out what a program without source does that its manual does not say |
| `migration` | give edges a new label and lose nothing, such as a property that only two have |
| `new-return` | write the same as another program, whose rules are only in the data |
| `race` | fix a program that is wrong only when several run at the same time |
| `write-loop` | make an import that writes row by row quick, safe to repeat, and all or nothing |

The **easy** cases are about a tea shop with 100 vertices. Nine start from a complaint, and two
are a review and a new command. A large model solves all of them with nothing at all.

## Run them

You need Docker, Go, and Claude Code, logged in. Each run is a session, which costs tokens.

```sh
evals/server/run.sh                       # the database, on port 18282 of this machine
go run ./evals -cases hard -n 3 run
go run ./evals -cases audit,race -model haiku run
docker stop gt-course-18282
```

Each case runs in several arms, which differ only in what the agent has:

- `tool`: the program, and one sentence that says it is installed
- `bare`: nothing
- `notes`: as `tool`, and the file of `-notes` as its `CLAUDE.md`

A text for agents, such as a skill, has to do better than `tool`: anyone can write one
sentence.

The results are in `.build/evals/<time>`: a summary, and for each run its transcript, the
program and the answer. Runs differ, so look at the table with each run before you believe a
difference. After a change to the grader, `go run ./evals -out FOLDER regrade` grades them again.

To go faster, start a second server with `evals/server/run.sh 18283`, and run other cases there
with `-url ws://127.0.0.1:18283/gremlin -out .build/evals/mine/2`. Then
`go run ./evals -out .build/evals/mine summary` puts the parts together.

**The graphs of the server are emptied.** Never point `-url` at one that you need.

The agent may change files in its folder, and run Go, `graph-traverser` and what is in its folder. It gets no settings, skills or servers of yours. This keeps it from
accidents, but it is no sandbox: a Go program can do anything that you can.

## Solve a case yourself, or give it to another agent

```sh
go run ./evals -cases 3 -folder /tmp/case make          # by number, which gives nothing away
# read /tmp/case/TASK.md, solve it, and write answer.json
go run ./evals -cases 3 -folder /tmp/case grade
```

## Add a case

Easy cases are in `cases.go`, and hard ones in `hard.go`. Say in `report` what the user sees,
not the cause. Then see whether the grader rejects the case as it starts, accepts its solution,
and notices harm to the graph:

```sh
GRAPH_TRAVERSER_COURSE_URL=ws://127.0.0.1:18282/gremlin go test -timeout 20m ./evals
```

If every arm fails the same part, suspect the case first. Read the transcripts: an agent that
refuses something sensible, or reads a sentence in another way, shows a fault in the case.

## What we found

In December 2026:

- Claude Opus 5.6 solved the cases as well without the program as with it. It writes small Go
  programs that read the graph.
- Claude Haiku 5.5 reviewed an import better with it (`audit`, 6 runs with and 5 without). It
  found the text that ends with a space in 6 of 6 runs, against 1 of 5. It blamed something
  that was right in 0 of 6, against 4 of 5.
- A skill that came with the program did no better than one sentence, so there is none.

Most differences that we saw at first were faults of the evals: a command that was refused, a
time limit on a busy machine, an answer that was right and not expected.
