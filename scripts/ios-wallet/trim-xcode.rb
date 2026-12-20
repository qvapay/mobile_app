# Recorta, EN LA COPIA, el proyecto de Xcode de la edición wallet-only: sin extensiones, sin
# módulos nativos de la cuenta, sin permisos ni capacidades que no usa. Lo llama stage.mjs.
# Uso: ruby trim-xcode.rb <copia> <versión> <build>
require 'xcodeproj'

stage, version, build = ARGV
ios = File.join(stage, 'ios')
project = Xcodeproj::Project.open(File.join(ios, 'QvaPay.xcodeproj'))
app = project.targets.find { |target| target.name == 'QvaPay' } or abort 'No está el target QvaPay'

# Extensiones (widgets y notificaciones)
extensions = project.targets.select { |target| target.respond_to?(:product_type) && target.product_type == 'com.apple.product-type.app-extension' }
app.dependencies.select { |dependency| extensions.include?(dependency.target) }.each(&:remove_from_project)
app.copy_files_build_phases.select { |phase| phase.name == 'Embed Foundation Extensions' }.each(&:remove_from_project)
extensions.each do |target|
  target.product_reference&.remove_from_project
  target.remove_from_project
end

# Módulos nativos y sonidos que solo usa la cuenta
NATIVE = %w[QPPush MiniAppShortcuts SharedStorageBridge AppIconChanger].freeze
project.files.select { |file| NATIVE.include?(File.basename(file.path.to_s, '.*')) || File.extname(file.path.to_s) == '.caf' }.each do |file|
  file.build_files.each(&:remove_from_project)
  file.remove_from_project
end

app.build_configurations.each do |config|
  settings = config.build_settings
  settings.delete('ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES')
  settings['CURRENT_PROJECT_VERSION'] = build
  settings['MARKETING_VERSION'] = version
  # Solo iPhone: en el iPad corre en modo compatible y no hace falta su ficha
  settings['TARGETED_DEVICE_FAMILY'] = '1'
  settings['SWIFT_ACTIVE_COMPILATION_CONDITIONS'] = "$(inherited) QVAPAY_WALLET_ONLY"
end
project.save

# Info.plist: los textos de permisos que quedan son los de la wallet
plist_path = File.join(ios, 'QvaPay/Info.plist')
plist = Xcodeproj::Plist.read_from_path(plist_path)
%w[
  LSApplicationQueriesSchemes UIBackgroundModes NSBonjourServices
  NSBluetoothAlwaysUsageDescription NSBluetoothPeripheralUsageDescription NSContactsUsageDescription
  NSLocalNetworkUsageDescription NSLocationWhenInUseUsageDescription NSMicrophoneUsageDescription
  NSPhotoLibraryUsageDescription
].each { |key| plist.delete(key) }
plist['NSAppTransportSecurity'].delete('NSExceptionDomains')
# Los dos avisos de permisos, en cada idioma de la app (el Info.plist lleva el español de reserva)
USAGE = {
  'es' => ['QvaPay usa la cámara para leer códigos QR de direcciones y de apps que quieras conectar.',
           'QvaPay usa Face ID para desbloquear tu wallet y confirmar tus envíos.'],
  'en' => ['QvaPay uses the camera to scan QR codes of addresses and of apps you want to connect.',
           'QvaPay uses Face ID to unlock your wallet and confirm what you send.'],
  'pt-BR' => ['O QvaPay usa a câmera para ler códigos QR de endereços e de apps que você queira conectar.',
              'O QvaPay usa o Face ID para desbloquear sua carteira e confirmar seus envios.'],
}.freeze
plist['NSCameraUsageDescription'], plist['NSFaceIDUsageDescription'] = USAGE['es']
Xcodeproj::Plist.write_to_path(plist, plist_path)
USAGE.each do |lang, (camera, face_id)|
  strings = File.join(ios, "QvaPay/#{lang}.lproj/InfoPlist.strings")
  abort "Falta #{strings}: revisa trim-xcode.rb" unless File.exist?(strings)
  File.write(strings, %("NSCameraUsageDescription" = "#{camera}";\n"NSFaceIDUsageDescription" = "#{face_id}";\n))
end

# Manifiesto de privacidad: lo que ESTA edición recoge. La tienda pide un correo y, en las
# recargas, el teléfono del destinatario; el pedido queda en QvaPay. Las direcciones públicas
# de la wallet van a QvaPay para el historial y los swaps, sin atarse a una identidad.
# Tiene que decir lo mismo que la ficha de privacidad de App Store Connect.
privacy_path = File.join(ios, 'QvaPay/PrivacyInfo.xcprivacy')
privacy = Xcodeproj::Plist.read_from_path(privacy_path)
collected = lambda do |type, linked|
  { 'NSPrivacyCollectedDataType' => type, 'NSPrivacyCollectedDataTypeLinked' => linked, 'NSPrivacyCollectedDataTypeTracking' => false,
    'NSPrivacyCollectedDataTypePurposes' => ['NSPrivacyCollectedDataTypePurposeAppFunctionality'] }
end
privacy['NSPrivacyCollectedDataTypes'] = [
  collected.call('NSPrivacyCollectedDataTypeEmailAddress', true),
  collected.call('NSPrivacyCollectedDataTypePhoneNumber', true),
  collected.call('NSPrivacyCollectedDataTypePurchaseHistory', true),
  collected.call('NSPrivacyCollectedDataTypeOtherFinancialInfo', false),
]
privacy['NSPrivacyTracking'] = false
Xcodeproj::Plist.write_to_path(privacy, privacy_path)

# Entitlements: ni push, ni dominios asociados, ni grupo de apps
Xcodeproj::Plist.write_to_path({}, File.join(ios, 'QvaPay/QvaPay.entitlements'))
