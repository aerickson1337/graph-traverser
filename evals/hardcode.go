package main

// The pieces of testdata/parcels/main.go that a case replaces, and what it puts there.

const loadCode = `// load gives the parcel the next free slot of the van. It writes only if the van is still as
// it was read, and else reads it again.
func (d *desk) load(code, van string) ([]any, error) {
	return nil, again(func() error {
		loaded, err := list(d.g.V().Has("van", "code", van).Values("loaded"))
		if err != nil || len(loaded) == 0 {
			return errors.Join(fmt.Errorf("no van %q", van), err)
		}
		n := loaded[0].(int32)
		done, err := list(d.parcel(code).Has("status", "STORED").As("p").
			V().Has("van", "code", van).Has("loaded", n).Property("loaded", n+1).
			AddE("loaded_on").From("p").Property("at", time.Now()).Property("slot", n+1).
			Select("p").Property("status", "LOADED").Count())
		if err == nil && done[0].(int64) == 0 {
			err = fmt.Errorf("%s is not stored, or %s has changed", code, van)
		}
		return err
	})
}`

// racingCode asks how many parcels are on the van, and then writes one more: two desks can
// get the same number.
const racingCode = `// load gives the parcel the next free slot of the van.
func (d *desk) load(code, van string) ([]any, error) {
	loaded, err := list(d.g.V().Has("van", "code", van).Values("loaded"))
	if err != nil || len(loaded) == 0 {
		return nil, errors.Join(fmt.Errorf("no van %q", van), err)
	}
	slot := loaded[0].(int32) + 1
	if err := <-d.parcel(code).Has("status", "STORED").As("p").
		V().Has("van", "code", van).
		AddE("loaded_on").From("p").Property("at", time.Now()).Property("slot", slot).
		Iterate(); err != nil {
		return nil, err
	}
	if err := <-d.g.V().Has("van", "code", van).Property("loaded", slot).Iterate(); err != nil {
		return nil, err
	}
	return nil, <-d.parcel(code).Property("status", "LOADED").Iterate()
}

var _ = rand.IntN`

const bookCode = `// book adds the parcels in a file, all or none, and leaves out those that are there already.
func (d *desk) book(file string) ([]any, error) {
	f, err := os.Open(file)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	rows, err := csv.NewReader(f).ReadAll()
	if err != nil {
		return nil, err
	}
	rows = rows[1:]
	var codes, need []any
	for _, r := range rows {
		codes = append(codes, r[0])
		for _, id := range r[2:6] {
			n, err := strconv.ParseInt(id, 10, 64)
			if err != nil {
				return nil, err
			}
			need = append(need, n)
		}
	}
	there, err := list(d.g.V().Has("parcel", "code", gremlingo.P.Within(codes...)).Values("code"))
	if err != nil {
		return nil, err
	}
	known, err := list(d.g.V(need...).Id())
	if err != nil {
		return nil, err
	}
	t, n := d.g.Inject(0), 0
	for i, r := range rows {
		if slices.Contains(there, any(r[0])) {
			continue
		}
		weight, err := strconv.ParseFloat(r[1], 64)
		if err != nil {
			return nil, err
		}
		p := "p" + strconv.Itoa(i)
		t = t.AddV("parcel").As(p).Property("code", r[0]).Property("weightKg", weight).Property("status", "STORED").
			Property("booked", time.Now()).Property("priority", int32(1))
		for k, id := range need[i*4 : i*4+4] {
			if !slices.Contains(known, id) {
				return nil, fmt.Errorf("%s: nothing has the id %d", r[0], id)
			}
			if k == 0 {
				t = t.V(id).AddE("sent").To(p)
				continue
			}
			t = t.V(id).AddE([]string{"", "addressed_to", "priced_by", "stored_at"}[k]).From(p)
		}
		n++
	}
	if n == 0 {
		return []any{0}, nil
	}
	return []any{n}, <-t.Iterate()
}`

// loopCode writes each parcel and each edge on its own.
const loopCode = `// book adds the parcels in a file.
func (d *desk) book(file string) ([]any, error) {
	f, err := os.Open(file)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	rows, err := csv.NewReader(f).ReadAll()
	if err != nil {
		return nil, err
	}
	for _, r := range rows[1:] {
		weight, err := strconv.ParseFloat(r[1], 64)
		if err != nil {
			return nil, err
		}
		if err := <-d.g.AddV("parcel").Property("code", r[0]).Property("weightKg", weight).Property("status", "STORED").
			Property("booked", time.Now()).Property("priority", int32(1)).Iterate(); err != nil {
			return nil, err
		}
		for i, label := range []string{"sent", "addressed_to", "priced_by", "stored_at"} {
			id, err := strconv.ParseInt(r[i+2], 10, 64)
			if err != nil {
				return nil, err
			}
			if there, err := list(d.g.V(id).Count()); err != nil || there[0].(int64) == 0 {
				return nil, errors.Join(fmt.Errorf("%s: nothing has the id %d", r[0], id), err)
			}
			t := d.parcel(r[0]).As("p").V(id)
			if label == "sent" {
				t = t.AddE(label).To("p")
			} else {
				t = t.AddE(label).From("p")
			}
			if err := <-t.Iterate(); err != nil {
				return nil, err
			}
		}
	}
	return []any{len(rows) - 1}, nil
}

var _ = slices.Contains[[]int]`

// migrateCode is a solution of the case "migration".
const migrateCode = `
		return nil, <-d.g.E().HasLabel("drives").As("e").
			OutV().As("o").Select("e").InV().As("i").
			AddE("assigned_to").From("o").To("i").As("n").
			SideEffect(gremlingo.T__.Select("e").Properties().As("p").
				Select("n").Property(gremlingo.T__.Select("p").Key(), gremlingo.T__.Select("p").Value())).
			Select("e").Drop().Iterate()
`

// returnCode is a solution of the case "new-return".
const returnCode = `
		reason, fee := strings.ToUpper(args[2]), 4.5
		if reason == "DAMAGED" || reason == "LATE" {
			fee = 0
		}
		return nil, errors.Join(
			d.unload(args[1]),
			<-d.parcel(args[1]).OutE("loaded_on").Drop().Iterate(),
			<-d.parcel(args[1]).Property("status", "RETURNING").As("p").
				Out("addressed_to").As("c").Select("p").Out("stored_at").As("d").
				AddV("return").As("r").Property("code", "R-"+strings.TrimPrefix(args[1], "P-")).Property("reason", reason).Property("state", "OPEN").
				Property("openedAt", time.Now().UnixMilli()).Property("fee", fee).
				AddE("concerns").From("r").To("p").AddE("requested_by").From("r").To("c").AddE("sent_to").From("r").To("d").Iterate())
`

const unloadCode = `// unload counts a parcel off the van that it is on, if it is on one.
func (d *desk) unload(code string) error {
	return again(func() error {
		loaded, err := list(d.parcel(code).Out("loaded_on").Values("loaded"))
		if err != nil || len(loaded) == 0 {
			return err
		}
		return <-d.parcel(code).Out("loaded_on").Property("loaded", loaded[0].(int32)-1).Iterate()
	})
}

// again repeats a write`
