$ErrorActionPreference = 'Stop'

$baseUrl = $env:SUPABASE_URL
$anonKey = $env:SUPABASE_ANON_KEY
$serviceKey = $env:SUPABASE_SERVICE_ROLE_KEY
if ([string]::IsNullOrWhiteSpace($baseUrl) -or [string]::IsNullOrWhiteSpace($anonKey) -or [string]::IsNullOrWhiteSpace($serviceKey)) {
  throw 'Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY.'
}

$target = [Uri]$baseUrl
if ($target.Host -notin @('127.0.0.1', 'localhost', '::1') -or $env:RLS_TEST_ALLOW_LOCAL -ne 'true') {
  throw 'Refusing auth smoke tests outside an explicitly enabled local Supabase project.'
}

$run = [guid]::NewGuid().ToString('N')
$email = "auth-smoke-$run@example.invalid"
$password = "AuthSmoke@$([guid]::NewGuid().ToString('N'))aA1!"
$userId = $null
$failures = 0

function Check($name, $condition) {
  if ($condition) { Write-Output "PASS $name" }
  else { Write-Output "FAIL $name"; $script:failures++ }
}

function Invoke-Json($method, $uri, $headers, $body) {
  $parameters = @{ Method = $method; Uri = $uri; Headers = $headers; ErrorAction = 'Stop' }
  if ($null -ne $body) {
    $parameters.ContentType = 'application/json'
    $parameters.Body = $body | ConvertTo-Json -Depth 8
  }
  Invoke-RestMethod @parameters
}

function Expect-Status($name, $status, [scriptblock]$request) {
  try {
    & $request | Out-Null
    Check $name $false
  } catch {
    if (-not $_.Exception.Response) { throw }
    Check $name ([int]$_.Exception.Response.StatusCode -eq $status)
  }
}

try {
  $headers = @{ apikey = $anonKey }
  $credentials = @{ email = $email; password = $password }
  Expect-Status 'public signup is disabled' 422 {
    Invoke-Json 'Post' "$baseUrl/auth/v1/signup" $headers $credentials
  }

  $adminLogin = Invoke-Json 'Post' "$baseUrl/auth/v1/token?grant_type=password" $headers @{
    email = 'seed-admin@example.local'
    password = 'LocalAdmin@12345'
  }
  $adminHeaders = @{ apikey = $anonKey; Authorization = "Bearer $($adminLogin.access_token)"; Origin = 'http://localhost:5173' }
  $status = Invoke-Json 'Get' "$baseUrl/rest/v1/lookup_marital_statuses?is_active=eq.true&select=id&limit=1" @{
    apikey = $anonKey; 'Accept-Profile' = 'app'
  } $null
  $createBody = @{
    email = $email
    password = $password
    profile = @{
      display_name = 'Smoke Test Member'; gender = 'other'; date_of_birth = '1990-01-01'
      marital_status_id = @($status)[0].id; mobile_number = '+919876543210'
      city = 'Chennai'; state = 'Tamil Nadu'; country = 'India'; occupation = 'Engineer'
      full_address = 'Synthetic test address'; about_me = 'A complete synthetic introduction for the portal smoke test.'
      partner_preferences = 'Values kindness and honest communication.'
    }
  }
  $invalid = $createBody.Clone()
  $invalid.profile = $createBody.profile.Clone()
  $invalid.profile.city = ''
  Expect-Status 'incomplete new profile is rejected before account creation' 400 {
    Invoke-Json 'Post' "$baseUrl/functions/v1/admin-create-user" $adminHeaders $invalid
  }
  $created = Invoke-Json 'Post' "$baseUrl/functions/v1/admin-create-user" $adminHeaders $createBody
  $userId = $created.user_id
  Check 'admin creates a member account' ($created.ok -and $userId)
  Check 'admin creation completes the profile operation' ($created.profile_saved -eq $true)

  $login = Invoke-Json 'Post' "$baseUrl/auth/v1/token?grant_type=password" $headers $credentials
  Check 'new member can log in immediately' (-not [string]::IsNullOrWhiteSpace($login.access_token))
  Check 'admin creates the member already confirmed' (-not [string]::IsNullOrWhiteSpace($login.user.email_confirmed_at))

  $memberHeaders = @{ apikey = $anonKey; Authorization = "Bearer $($login.access_token)"; Origin = 'http://localhost:5173'; 'Accept-Profile' = 'app' }
  $profile = Invoke-Json 'Get' "$baseUrl/rest/v1/profiles?user_id=eq.$userId&select=*" $memberHeaders $null
  $profile = @($profile)[0]
  Check 'admin creation saves the draft and all profile details' ($profile.status -eq 'draft' -and
    @($createBody.profile.Keys | Where-Object { $_ -ne 'partner_preferences' -and $profile.$_ -ne $createBody.profile[$_] }).Count -eq 0)
  $preferences = Invoke-Json 'Get' "$baseUrl/rest/v1/partner_preferences?profile_id=eq.$($profile.id)&select=additional_preferences" $memberHeaders $null
  Check 'admin creation saves partner preferences' (@($preferences)[0].additional_preferences.description -eq $createBody.profile.partner_preferences)

  $consent = Invoke-Json 'Get' "$baseUrl/rest/v1/consent_records?user_id=eq.$userId&select=consent_type" $memberHeaders $null
  Check 'provisioning does not record member consent' (@($consent | Where-Object { $_ }).Count -eq 0)

  Expect-Status 'member cannot create accounts' 403 {
    Invoke-Json 'Post' "$baseUrl/functions/v1/admin-create-user" $memberHeaders $createBody
  }

  $replacement = "NewAuthSmoke@$([guid]::NewGuid().ToString('N'))aA1!"
  $resetBody = @{ user_id = $userId; password = $replacement }
  Expect-Status 'member cannot use admin password change' 403 {
    Invoke-Json 'Post' "$baseUrl/functions/v1/admin-set-password" $memberHeaders $resetBody
  }
  Expect-Status 'admin password change cannot target a staff account' 403 {
    Invoke-Json 'Post' "$baseUrl/functions/v1/admin-set-password" $adminHeaders @{
      user_id = $adminLogin.user.id
      password = $replacement
    }
  }

  $memberPassword = @{ password = $replacement; data = @{ portal_password_change_id = [guid]::NewGuid().ToString() } }
  Expect-Status 'member cannot change their own password through Auth' 500 {
    Invoke-Json 'Put' "$baseUrl/auth/v1/user" $memberHeaders $memberPassword
  }

  $reset = Invoke-Json 'Post' "$baseUrl/functions/v1/admin-set-password" $adminHeaders $resetBody
  Check 'administrator can change a member password' ($reset.ok -eq $true)
  Expect-Status 'previous password is rejected' 400 {
    Invoke-Json 'Post' "$baseUrl/auth/v1/token?grant_type=password" $headers $credentials
  }
  $credentials.password = $replacement
  $updatedLogin = Invoke-Json 'Post' "$baseUrl/auth/v1/token?grant_type=password" $headers $credentials
  Check 'replacement password works' (-not [string]::IsNullOrWhiteSpace($updatedLogin.access_token))

  $updatedHeaders = @{ apikey = $anonKey; Authorization = "Bearer $($updatedLogin.access_token)" }
  Expect-Status 'a previous admin marker cannot authorize a member password change' 500 {
    Invoke-Json 'Put' "$baseUrl/auth/v1/user" $updatedHeaders @{
      password = $password
      data = @{ portal_password_change_id = $updatedLogin.user.app_metadata.portal_password_change_id }
    }
  }
  $secondChange = Invoke-Json 'Post' "$baseUrl/functions/v1/admin-set-password" $adminHeaders @{ user_id = $userId; password = $password }
  Check 'admin can change the same member password again' ($secondChange.ok -eq $true)

  Invoke-Json 'Post' "$baseUrl/auth/v1/recover" $headers @{ email = $email } | Out-Null
  $mailSearch = Invoke-RestMethod -Method Get -Uri "http://127.0.0.1:54324/api/v1/search?query=to:$email"
  Check 'password recovery sends no email' ($null -ne $mailSearch.PSObject.Properties['messages'] -and @($mailSearch.messages | Where-Object { $_ }).Count -eq 0)
} catch {
  Write-Output "FAIL auth smoke request: $($_.Exception.Message)"
  $failures++
} finally {
  if ($userId) {
    $cleanupHeaders = @{ apikey = $anonKey; Authorization = "Bearer $serviceKey" }
    try {
      Invoke-RestMethod -Method Delete -Uri "$baseUrl/auth/v1/admin/users/$userId" -Headers $cleanupHeaders -ErrorAction Stop | Out-Null
      Write-Output 'PASS temporary user cleanup'
    } catch {
      Write-Output "FAIL temporary user cleanup for ${email}: $($_.Exception.Message)"
      $failures++
    }
  }
}

if ($failures -gt 0) { throw "Auth smoke tests failed: $failures failure(s)." }
Write-Output 'All auth smoke tests passed.'
