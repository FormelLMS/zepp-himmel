AppSettingsPage({
  build() {
    const title = (value) => Text({ bold: true, paragraph: true, style: { fontSize: '18px' } }, value)
    return View({ style: { padding: '16px' } }, [
      title('Favoriten'),
      Text({ paragraph: true, style: { fontSize: '14px', color: '#666' } },
        'Ortsnamen in Deutschland eintragen, z. B. Cuxhaven oder Norddeich. Danach die App auf der Uhr neu öffnen.'),
      ...[1, 2, 3, 4, 5].map((i) => TextInput({ label: 'Ort ' + i, settingsKey: 'fav' + i })),
      Text({ paragraph: true, style: { fontSize: '12px', color: '#888' } },
        'Ortsnamen: © OpenStreetMap-Mitwirkende. Gezeiten: © Bundesamt für Seeschifffahrt und Hydrographie (BSH), CC BY 4.0, gekürzt.')
    ])
  }
})
