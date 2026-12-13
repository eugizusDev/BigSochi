-- The original dump pins both drives inside the pedestrian Olympic Park.
-- Match the old seed exactly so later editorial changes always take priority.
update starter_route
set waypoints = '[
  {"lng":39.92309,"lat":43.42666},
  {"lng":39.94233,"lat":43.41528},
  {"lng":39.96034,"lat":43.40359}
]'::jsonb
where slug = 'olympic-park-drive' and mode = 'car' and status = 'published'
  and waypoints = '[
    {"lng":39.719,"lat":43.591},
    {"lng":39.976,"lat":43.479},
    {"lng":39.956,"lat":43.4058}
  ]'::jsonb;

update starter_route
set waypoints = jsonb_set(waypoints, '{0}', '{"lng":39.7232,"lat":43.5804}'::jsonb)
where slug = 'rosa-khutor-scenic-drive' and mode = 'car' and status = 'published'
  and waypoints = '[
    {"lng":39.956,"lat":43.4058},
    {"lng":40.2065,"lat":43.6797},
    {"lng":40.302,"lat":43.6602}
  ]'::jsonb;
