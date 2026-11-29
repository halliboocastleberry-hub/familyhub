CREATE INDEX dated_reminders ON items(json_extract(data,'$.value')) WHERE kind='reminder';
CREATE INDEX opted_in_birthdays ON items(substr(json_extract(data,'$.value'),6)) WHERE kind='birthday' AND json_extract(data,'$.notify')=1;
